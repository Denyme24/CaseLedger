"""Stage 2 - Multi-hop prompting: facts -> legal issues -> applicable law -> precedents -> reasoning.

Each hop is grounded in the retrieved sources, which are referenced by id (S1..Sn)
so the precedents the model relies on are traceable for verification."""
from caseledger.llm import chat_json

SCHEMA = {
    "type": "object",
    "properties": {
        "issues": {
            "type": "array",
            "maxItems": 3,
            "items": {
                "type": "object",
                "properties": {
                    "issue": {"type": "string"},
                    "applicable_law": {"type": "array", "items": {"type": "string"}},
                    "precedents": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "source_id": {"type": "string"},
                                "case_name": {"type": "string"},
                                "citation": {"type": "string"},
                                "proposition": {"type": "string"},
                            },
                            "required": ["source_id", "case_name", "citation", "proposition"],
                        },
                    },
                    "reasoning": {"type": "string"},
                },
                "required": ["issue", "applicable_law", "precedents", "reasoning"],
            },
        }
    },
    "required": ["issues"],
}

SYSTEM = """You are a careful Indian legal analyst. Reason step by step, in hops:
hop 1 - identify the distinct legal issues raised by the facts and question (at most 3);
hop 2 - for each issue, name the applicable constitutional / statutory provisions;
hop 3 - for each issue, pick the precedents from the SOURCES that bear on it and state, in one sentence, the legal proposition each one stands for;
hop 4 - apply those propositions to the facts in a short reasoning paragraph.

Rules:
- Cite ONLY cases that appear in SOURCES. Copy case_name and citation exactly as written there and give the source_id (e.g. "S3").
- If no source supports an issue, leave its precedents empty rather than inventing one.
- Keep each proposition faithful to what the source passage actually says."""


def format_sources(chunks: list[dict]) -> str:
    return "\n\n".join(
        f"[S{i}] {c['case_name']} | {c['citation']} | {c.get('year') or 'n.d.'} | section: {c['role']}\n{c['text']}"
        for i, c in enumerate(chunks, 1)
    )


def analyse(facts: str, query: str, chunks: list[dict]) -> list[dict]:
    user = f"SOURCES:\n{format_sources(chunks)}\n\nCASE FACTS:\n{facts or '(not provided)'}\n\nLEGAL QUESTION:\n{query}"
    result = chat_json([{"role": "system", "content": SYSTEM}, {"role": "user", "content": user}], SCHEMA)
    issues = result.get("issues", [])[:3]
    by_id = {f"S{i}": c for i, c in enumerate(chunks, 1)}
    for issue in issues:
        for p in issue.get("precedents", []):
            src = by_id.get(p.get("source_id", "").strip("[]"))
            p["source_doc_id"] = src["doc_id"] if src else None
    return issues
