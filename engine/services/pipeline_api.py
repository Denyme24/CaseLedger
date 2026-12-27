"""CaseLedger online pipeline: hybrid retrieval -> multi-hop reasoning -> verdict + confidence,
then an HTTP call to the independent verifier service.

    uvicorn services.pipeline_api:app --port 9000
"""
import time
import uuid
from typing import Literal

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from caseledger import llm, models
from caseledger.config import settings
from caseledger.corpus import catalog
from caseledger.reasoning.multihop import analyse
from caseledger.reasoning.predict import VERDICT_LABELS, baseline_answer, finalise, predict
from caseledger.retrieval.hybrid import dense_only, hybrid_search, stats as index_stats

app = FastAPI(title="CaseLedger Pipeline")


@app.on_event("startup")
def _warmup():
    models.warmup()
    index_stats()
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


class Filters(BaseModel):
    year_from: int | None = None
    year_to: int | None = None


class ResearchRequest(BaseModel):
    facts: str = ""
    query: str
    mode: Literal["caseledger", "baseline"] = "caseledger"
    filters: Filters = Filters()


def _verify(answer: str, claims: list[dict]) -> dict:
    url = settings()["services"]["verifier_url"]
    try:
        r = httpx.post(f"{url}/verify", json={"answer": answer, "claims": claims}, timeout=600)
        r.raise_for_status()
        return r.json()
    except httpx.HTTPError as e:
        raise HTTPException(502, f"Citation verifier unavailable: {e}")


@app.post("/api/research")
def research(req: ResearchRequest):
    if not req.query.strip():
        raise HTTPException(400, "query is required")
    timings, t = {}, time.time()
    search_text = f"{req.query}\n{req.facts}".strip()
    yf, yt = req.filters.year_from, req.filters.year_to

    if req.mode == "baseline":
        chunks = dense_only(search_text, year_from=yf, year_to=yt)
        timings["retrieval"] = time.time() - t; t = time.time()
        issues, timings["reasoning"] = [], 0.0
        answer = baseline_answer(req.facts, req.query, chunks)
        prediction = {"verdict": "UNCERTAIN", "verdict_label": "Not estimated (baseline gives no calibrated verdict)",
                      "summary": "", "stated_confidence": 0, "agreement": 0, "confidence": 0, "samples": []}
        timings["prediction"] = time.time() - t; t = time.time()
        claims = []
        method = "dense vector search only (baseline)"
    else:
        chunks = hybrid_search(search_text, year_from=yf, year_to=yt)
        timings["retrieval"] = time.time() - t; t = time.time()
        issues = analyse(req.facts, req.query, chunks)
        timings["reasoning"] = time.time() - t; t = time.time()
        prediction = predict(req.facts, req.query, chunks, issues)
        answer = prediction.pop("answer_markdown")
        timings["prediction"] = time.time() - t; t = time.time()
        claims = [p for i in issues for p in i.get("precedents", [])]
        method = "hybrid: dense (bge-small) + BM25, RRF fusion, cross-encoder rerank"

    verification = _verify(answer, claims)
    if req.mode == "caseledger":
        # A verdict resting on citations that did not check out deserves less confidence.
        prediction = finalise(prediction, verification["summary"])
    timings["verification"] = time.time() - t
    timings["total"] = sum(timings.values())

    return {
        "id": uuid.uuid4().hex,
        "mode": req.mode,
        "query": req.query,
        "facts": req.facts,
        "retrieval": {"method": method, "chunks": chunks},
        "analysis": {"issues": issues},
        "prediction": prediction,
        "answer_markdown": answer,
        "citations": verification["citations"],
        "verification_summary": verification["summary"],
        "timings_ms": {k: int(v * 1000) for k, v in timings.items()},
    }


@app.get("/api/health")
def health():
    url = settings()["services"]["verifier_url"]
    try:
        verifier = httpx.get(f"{url}/health", timeout=5).json()
    except httpx.HTTPError as e:
        verifier = {"status": "down", "error": str(e)}
    return {"pipeline": "ok", "llm": llm.health(), "verifier": verifier}


@app.get("/api/stats")
def stats():
    cat = catalog()
    years = [c["year"] for c in cat if c.get("year")]
    return {
        "judgments": len(cat),
        "chunks": index_stats()["chunks"],
        "year_range": [min(years), max(years)] if years else None,
        "verdict_labels": VERDICT_LABELS,
        "llm_model": settings()["llm"]["model"],
    }
