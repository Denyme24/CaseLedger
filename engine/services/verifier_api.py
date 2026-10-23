"""Citation verification microservice (decoupled from the generation pipeline).

    uvicorn services.verifier_api:app --port 9100
"""
from fastapi import FastAPI
from pydantic import BaseModel

from caseledger import models
from caseledger.corpus import catalog, cited_elsewhere
from caseledger.verification.verifier import verify

app = FastAPI(title="CaseLedger Citation Verifier")


@app.on_event("startup")
def _warmup():
    models.warmup()
    catalog()
    cited_elsewhere()


class Claim(BaseModel):
    case_name: str = ""
    citation: str = ""
    proposition: str = ""


class VerifyRequest(BaseModel):
    answer: str
    claims: list[Claim] = []


@app.post("/verify")
def verify_endpoint(req: VerifyRequest):
    return verify(req.answer, [c.model_dump() for c in req.claims])


@app.get("/health")
def health():
    return {"status": "ok", "knowledge_base_cases": len(catalog()), "known_cited_cases": len(cited_elsewhere())}
