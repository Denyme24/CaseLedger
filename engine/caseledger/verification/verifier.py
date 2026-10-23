"""Stage 4 - Citation verification (source matching engine).

Runs independently of retrieval: it audits any generated text against the ground-truth
knowledge base (catalog + full judgments), not against what the generator happened to see.

  1. extract  - every cited case (structured claims + LLM extraction + reporter-citation regex)
  2. exists?  - match name / reporter citation against the catalog; a case that is only
                 cited by knowledge-base judgments is real but uncheckable -> UNVERIFIED;
                 found nowhere                                            -> FABRICATED
  3. supports? - rerank passages of the matched judgment against the proposition and let
                 an LLM judge decide entailment                           -> VERIFIED / UNVERIFIED
"""
import re
import uuid

from rapidfuzz import fuzz

from caseledger import models
from caseledger.config import settings
from caseledger.corpus import ROLE_GROUP, catalog, cited_elsewhere, load_doc, mentioned_in_corpus, party_names
from caseledger.llm import chat_json

REPORTER = re.compile(
    r"\(\d{4}\)\s*\d+\s*SCC\s*\d+"            # (2003) 6 SCC 123
    r"|\bAIR\s*\d{4}\s*(?:SC|SUPREME COURT)\s*\d+"  # AIR 1980 SC 898
    r"|\b\d{4}\s*AIR\s*\d+"                   # 1982 AIR 1325
    r"|\b\d{4}\s*\(\d+\)\s*SCC\s*\d+"         # 1982 (3) SCC 24
    r"|\b\d{4}\s*SCR\s*\(\d+\)\s*\d+"         # 1983 SCR (1) 145
    r"|\(\d{4}\)\s*\d+\s*SCR\s*\d+"           # (1983) 1 SCR 145
    r"|\b\d{4}\s*SCC\s*OnLine\s*SC\s*\d+",
    re.I,
)

EXTRACT_SCHEMA = {
    "type": "object",
    "properties": {
        "citations": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "case_name": {"type": "string"},
                    "citation": {"type": "string"},
                    "proposition": {"type": "string"},
                },
                "required": ["case_name", "citation", "proposition"],
            },
        }
    },
    "required": ["citations"],
}
JUDGE_SCHEMA = {
    "type": "object",
    "properties": {"supported": {"type": "boolean"}, "reason": {"type": "string"}},
    "required": ["supported", "reason"],
}


def norm_citation(c: str) -> str:
    c = c.upper().replace("SUPREME COURT", "SC")
    return re.sub(r"[^A-Z0-9]", "", c)


def extract_citations(text: str) -> list[dict]:
    """LLM pass that lists every court decision cited in free text, plus a regex sweep
    for reporter citations the LLM may have skipped."""
    if not text.strip():
        return []
    found = chat_json([
        {"role": "system", "content": "Extract every court judgment / case law cited in the text. For each give the case name "
                                      "exactly as written, the reporter citation if any (else empty string) and the legal "
                                      "proposition the text cites it for. Do not add cases that are not in the text. "
                                      "Statutes and sections are NOT cases."},
        {"role": "user", "content": text},
    ], EXTRACT_SCHEMA, temperature=0).get("citations", [])
    for c in found:
        c["case_name"] = c["case_name"].strip(" *_")
    seen = {norm_citation(c["citation"]) for c in found if c.get("citation")}
    for m in REPORTER.finditer(text):
        if norm_citation(m.group(0)) not in seen:
            seen.add(norm_citation(m.group(0)))
            sentence = text[max(0, m.start() - 200): m.end() + 100]
            found.append({"case_name": "", "citation": m.group(0), "proposition": sentence.strip()})
    return found


def _merge(claims: list[dict], extracted: list[dict]) -> list[dict]:
    merged = list(claims)
    for e in extracted:
        dup = any(
            (e["case_name"] and c["case_name"] and fuzz.token_set_ratio(e["case_name"], c["case_name"]) > 85)
            or (e["citation"] and c["citation"] and norm_citation(e["citation"]) == norm_citation(c["citation"]))
            for c in merged
        )
        if not dup:
            merged.append(e)
    return merged


def _match_name(case_name: str, entries: list[dict]) -> dict | None:
    pet, resp = party_names(case_name)
    best, best_score = None, 0
    for entry in entries:
        if resp and entry["respondent"]:
            score = min(fuzz.token_set_ratio(pet, entry["petitioner"]), fuzz.token_set_ratio(resp, entry["respondent"]))
        else:
            score = fuzz.token_set_ratio(case_name, entry["case_name"]) if len(pet) > 12 else 0
        if score > best_score:
            best, best_score = entry, score
    return best if best and best_score >= settings()["verification"]["name_match_threshold"] else None


def match_case(case_name: str, citation: str) -> tuple[dict | None, str]:
    cfg = settings()["verification"]
    cat = catalog()
    if citation and REPORTER.search(citation):
        target = norm_citation(citation)
        for entry in cat:
            for c in entry["citations"]:
                if fuzz.ratio(target, norm_citation(c)) >= cfg["citation_match_threshold"]:
                    return entry, "reporter citation"
    if case_name:
        entry = _match_name(case_name, cat)
        if entry:
            return entry, "case name"
    return None, ""


def _passages(doc: dict) -> list[dict]:
    out = []
    for p in doc["paragraphs"]:
        if len(p["text"]) >= 80:
            out.append({"text": p["text"][:1500], "role": ROLE_GROUP.get(p["role"], "Other")})
    return out


def check_support(proposition: str, doc: dict) -> tuple[bool, dict | None, str]:
    passages = _passages(doc)
    if not passages or not proposition.strip():
        return False, None, "No proposition to check."
    scores = models.rerank(proposition, [p["text"] for p in passages])
    ranked = sorted(zip(passages, scores), key=lambda x: x[1], reverse=True)[: settings()["verification"]["support_passages"]]
    evidence = "\n\n".join(f"[P{i}] {p['text']}" for i, (p, _) in enumerate(ranked, 1))
    verdict = chat_json([
        {"role": "system", "content": "You verify legal citations. Decide whether the judgment passages SUPPORT the proposition "
                                      "attributed to the case (the case holds or clearly states it). Paraphrase is fine; a "
                                      "proposition the passages do not address, or that contradicts them, is NOT supported. "
                                      "Give a one-sentence reason."},
        {"role": "user", "content": f"CASE: {doc['case_name']}\nPROPOSITION: {proposition}\n\nPASSAGES:\n{evidence}"},
    ], JUDGE_SCHEMA, temperature=0)
    top, score = ranked[0]
    return bool(verdict.get("supported")), {"text": top["text"], "role": top["role"], "score": round(float(score), 3)}, verdict.get("reason", "")


def verify(answer: str, claims: list[dict] | None = None) -> dict:
    claims = [{"case_name": c.get("case_name", ""), "citation": c.get("citation", ""), "proposition": c.get("proposition", "")}
              for c in (claims or [])]
    items = _merge(claims, extract_citations(answer))
    results = []
    for c in items:
        entry, how = match_case(c["case_name"], c["citation"])
        base = {"id": uuid.uuid4().hex[:8], "case_name": c["case_name"] or (entry or {}).get("case_name", ""),
                "citation": c["citation"], "proposition": c["proposition"]}
        if entry is None and c["case_name"] and (known := _match_name(c["case_name"], cited_elsewhere())):
            results.append(base | {
                "status": "UNVERIFIED", "evidence": None,
                "matched_case": {"doc_id": known["doc_id"], "case_name": known["case_name"], "citations": [],
                                 "year": None, "url": known["url"]},
                "explanation": f"Real case (cited in {'; '.join(known['cited_in'][:2])}), but its full text is not in the "
                               f"knowledge base, so the proposition cannot be checked against the source.",
            })
            continue
        if entry is None and (mention := mentioned_in_corpus(c["case_name"], c["citation"])):
            results.append(base | {
                "status": "UNVERIFIED", "evidence": None, "matched_case": None,
                "explanation": f"Real case named in the text of {mention['case_name']}, but its own judgment is not in the "
                               f"knowledge base, so the proposition cannot be checked against the source.",
            })
            continue
        if entry is None:
            results.append(base | {
                "status": "FABRICATED", "matched_case": None, "evidence": None,
                "explanation": f"No judgment matching this name or citation exists in the CaseLedger knowledge base "
                               f"({len(catalog())} Supreme Court judgments) or among the cases they cite or mention.",
            })
            continue
        matched = {k: entry[k] for k in ("doc_id", "case_name", "citations", "year", "url")}
        doc = load_doc(entry["doc_id"])
        supported, evidence, reason = check_support(c["proposition"], doc) if doc else (False, None, "Judgment text unavailable.")
        mismatch = ""
        if c["citation"] and REPORTER.search(c["citation"]) and how == "case name" and not any(
                fuzz.ratio(norm_citation(c["citation"]), norm_citation(x)) >= 92 for x in entry["citations"]):
            supported, mismatch = False, f" Citation '{c['citation']}' does not belong to this judgment."
        results.append(base | {
            "status": "VERIFIED" if supported else "UNVERIFIED",
            "matched_case": matched, "evidence": evidence,
            "explanation": f"Matched by {how}. {reason}{mismatch}".strip(),
        })
    summary = {"total": len(results)} | {
        s.lower(): sum(r["status"] == s for r in results) for s in ("VERIFIED", "UNVERIFIED", "FABRICATED")
    }
    return {"citations": results, "summary": summary}
