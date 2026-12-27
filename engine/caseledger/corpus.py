"""Corpus access, rationale-aware chunking and the case catalog (verification ground truth)."""
import json
import re
from functools import lru_cache

from caseledger.config import path, settings

# Indian Kanoon rhetorical roles grouped into the sections we chunk by.
ROLE_GROUP = {
    "Facts": "Facts",
    "Issue": "Issue",
    "PetArg": "Arguments",
    "RespArg": "Arguments",
    "Precedent": "Precedent",
    "Section": "Statute",
    "CDiscource": "Reasoning",
    "Conclusion": "Conclusion",
}
# Header boilerplate ("CRIMINAL APPELLATE JURISDICTION: ...") adds noise to vector search.
BOILERPLATE = re.compile(r"^(civil|criminal) (appellate|original) jurisdiction|^(with|and)$|^judgment$|^for the (appellant|respondent)", re.I)
REPORTER_PREFERENCE = ("SCC", "AIR", "SCR")


def load_docs() -> list[dict]:
    return [json.loads(p.read_text()) for p in sorted(path("corpus_dir").glob("*.json"))]


def load_doc(doc_id: str) -> dict | None:
    p = path("corpus_dir") / f"{doc_id}.json"
    return json.loads(p.read_text()) if p.exists() else None


def primary_citation(doc: dict) -> str:
    for reporter in REPORTER_PREFERENCE:
        for c in doc.get("citations", []):
            if reporter in c.upper():
                return c
    return doc["citations"][0] if doc.get("citations") else f"Indian Kanoon {doc['doc_id']}"


def _useful(p: dict) -> bool:
    return len(p["text"]) >= 40 and not BOILERPLATE.search(p["text"])


def rationale_record(doc: dict) -> str:
    """Condensed facts + issues + holding: the 'rationale' view of a judgment that is
    indexed alongside raw chunks so retrieval isn't dominated by procedural noise."""
    picks = {"Facts": [], "Issue": [], "Conclusion": []}
    for p in doc["paragraphs"]:
        group = ROLE_GROUP.get(p["role"])
        if group in picks and _useful(p) and not p["quote"]:
            picks[group].append(p["text"])
    facts = " ".join(picks["Facts"])[:700]
    issues = " ".join(picks["Issue"][1:])[:500]
    holding = " ".join(picks["Conclusion"][-3:])[:600]
    statutes = ", ".join(doc.get("statutes", [])[:12])
    return (f"Facts: {facts}\nIssues: {issues}\nStatutes: {statutes}\nHolding: {holding}\n"
            f"Outcome: {doc.get('outcome', 'UNKNOWN')}").strip()


def chunk_doc(doc: dict) -> list[dict]:
    max_chars = settings()["retrieval"]["max_chunk_chars"]
    chunks, buf, buf_role = [], [], None

    def flush():
        if buf:
            chunks.append({"role": buf_role, "text": " ".join(buf)})

    for p in doc["paragraphs"]:
        if not _useful(p):
            continue
        group = ROLE_GROUP.get(p["role"], "Other")
        text = p["text"]
        if buf and (group != buf_role or sum(map(len, buf)) + len(text) > max_chars):
            flush()
            buf = []
        buf_role = group
        while len(text) > max_chars:  # very long paragraphs
            chunks.append({"role": group, "text": text[:max_chars]})
            text = text[max_chars - 150:]
        buf.append(text)
    flush()
    chunks.append({"role": "Rationale", "text": rationale_record(doc)})
    return chunks


def party_names(case_name: str) -> tuple[str, str]:
    parts = re.split(r"\s+v(?:s|ersus)?\.?\s+", case_name, maxsplit=1, flags=re.I)
    clean = lambda s: re.sub(r"\b(etc\.?|and others|& ors\.?|& anr\.?|anr\.?|ors\.?)\b", "", s, flags=re.I).strip(" .,&")
    return (clean(parts[0]), clean(parts[1]) if len(parts) > 1 else "")


def build_catalog(docs: list[dict]) -> list[dict]:
    catalog = []
    for d in docs:
        pet, resp = party_names(d["case_name"])
        catalog.append({
            "doc_id": d["doc_id"],
            "case_name": d["case_name"],
            "petitioner": pet,
            "respondent": resp,
            "citations": d.get("citations", []),
            "primary_citation": primary_citation(d),
            "year": d.get("year"),
            "url": d["url"],
            "outcome": d.get("outcome"),
        })
    return catalog


@lru_cache
def cited_elsewhere() -> list[dict]:
    """Cases that judgments in the knowledge base cite (linked by Indian Kanoon) but whose
    full text is not in the corpus: real cases we can recognise but cannot check for support."""
    in_kb = {c["doc_id"] for c in catalog()}
    known: dict[str, dict] = {}
    for d in load_docs():
        for c in d.get("cited_cases", []):
            if c["doc_id"] in in_kb or not re.search(r"\bv(s|ersus)?\.?\s", c["name"], re.I):
                continue
            entry = known.setdefault(c["doc_id"], {"doc_id": c["doc_id"], "case_name": c["name"],
                                                   "url": f"https://indiankanoon.org/doc/{c['doc_id']}/", "cited_in": []})
            if len(entry["cited_in"]) < 3:
                entry["cited_in"].append(d["case_name"])
    for e in known.values():
        e["petitioner"], e["respondent"] = party_names(e["case_name"])
    return list(known.values())


@lru_cache
def _full_texts() -> list[tuple[str, str, str]]:
    return [(d["doc_id"], d["case_name"], " ".join(p["text"] for p in d["paragraphs"]).lower()) for d in load_docs()]


GENERIC_PARTY = re.compile(r"^(the )?(state|union of india|union|government|commissioner|collector)\b", re.I)


def mentioned_in_corpus(case_name: str, citation: str) -> dict | None:
    """Finds a knowledge-base judgment whose text names this case (plain-text mention, no link).
    Matches a reporter citation verbatim, or the distinctive party name followed closely by the other party."""
    cit = citation.lower().strip(" []")
    pet, resp = party_names(case_name)
    pet, resp = pet.lower().strip("*_ "), resp.lower().strip("*_ ")
    anchor, other = (resp, pet) if GENERIC_PARTY.match(pet) else (pet, resp)
    anchor = anchor.split(" @ ")[0][:40]
    for doc_id, name, text in _full_texts():
        if len(cit) >= 10 and cit in text:
            return {"doc_id": doc_id, "case_name": name}
        if len(anchor) < 6:
            continue
        for m in re.finditer(re.escape(anchor), text):
            window = text[max(0, m.start() - 150): m.end() + 150]
            if not other or other.split()[0] in window:
                return {"doc_id": doc_id, "case_name": name}
    return None


@lru_cache
def catalog() -> list[dict]:
    p = path("catalog")
    return json.loads(p.read_text()) if p.exists() else []
