"""Uploaded-document analyzer (Q&A over the PDF last parsed by the Go backend), on the local LLM.

    uvicorn services.analyzer_api:app --port 9001
"""
from collections import defaultdict

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from caseledger.llm import chat

BACKEND_PLAIN_TEXT = "http://127.0.0.1:8000/api/plain-text"
MAX_DOC_CHARS = 20000

app = FastAPI(title="CaseLedger Document Analyzer")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

PROMPT = """You are an expert legal document analyzer specializing in Indian law. Analyze the document for the query.

Document content:
{document}

Structure your answer as:
1. DOCUMENT ANALYSIS - assessment of the document's content as it relates to the query.
2. KEY POINTS - the most relevant sections and what they say.
3. LEGAL IMPLICATIONS - provisions involved, how they apply, likely consequences.
4. RECOMMENDATIONS - concrete advice.

Previous interactions:
{memory}

Query: {question}"""

memory_store: dict[str, list[str]] = defaultdict(list)
latest = {"query": "Summarize this document", "user_id": "default_user"}


class AnalyzeRequest(BaseModel):
    query: str
    userDetails: dict = {}


def _document() -> str:
    try:
        r = httpx.get(BACKEND_PLAIN_TEXT, timeout=10)
    except httpx.HTTPError:
        return ""
    return r.text.strip()[:MAX_DOC_CHARS] if r.status_code == 200 else ""


def _run(question: str, user_id: str) -> dict:
    document = _document()
    if not document:
        raise HTTPException(404, "No parsed document available")
    memory = "\n\n".join(memory_store[user_id]) or "None."
    answer = chat([{"role": "user", "content": PROMPT.format(document=document, memory=memory, question=question)}])
    memory_store[user_id] = (memory_store[user_id] + [f"User asked: {question}\nAssistant answered: {answer}"])[-5:]
    return {"status": "success", "query": question, "document_available": True, "langchain_response": answer}


@app.post("/api/analyze")
def analyze(req: AnalyzeRequest):
    latest["query"] = req.query
    latest["user_id"] = req.userDetails.get("id", "default_user")
    return _run(req.query, latest["user_id"])


@app.get("/api/analyze")
def latest_analysis():
    return _run(latest["query"], latest["user_id"])
