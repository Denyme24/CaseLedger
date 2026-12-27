"""Stage 3 - LLM generation: verdict + confidence, calibrated with self-consistency sampling.

final confidence = w * model-stated confidence + (1 - w) * agreement across N samples
(w = prediction.stated_confidence_weight). Fitting w / temperature scaling on held-out
cases is the calibration step planned for the next phase."""
import json
from collections import Counter

from caseledger.config import settings
from caseledger.llm import chat, chat_json
from caseledger.reasoning.multihop import format_sources

VERDICTS = ["ALLOWED", "DISMISSED", "PARTLY_ALLOWED"]
# The model answers "is the relief sought granted?" - asking for ALLOWED/DISMISSED directly
# makes it confuse whose appeal is meant (e.g. acquittal sought vs conviction upheld).
OUTCOMES = {"GRANTED": "ALLOWED", "REFUSED": "DISMISSED", "PARTLY_GRANTED": "PARTLY_ALLOWED"}
VERDICT_LABELS = {
    "ALLOWED": "Relief likely to be granted (appeal / petition allowed)",
    "DISMISSED": "Relief likely to be refused (appeal / petition dismissed)",
    "PARTLY_ALLOWED": "Relief likely to be granted in part",
    "UNCERTAIN": "Outcome uncertain",
}

GENERATION_SCHEMA = {
    "type": "object",
    "properties": {
        "relief_sought": {"type": "string"},
        "outcome": {"type": "string", "enum": list(OUTCOMES)},
        "confidence": {"type": "integer", "minimum": 0, "maximum": 100},
        "summary": {"type": "string"},
        "answer_markdown": {"type": "string"},
    },
    "required": ["relief_sought", "outcome", "confidence", "summary", "answer_markdown"],
}
SAMPLE_SCHEMA = {
    "type": "object",
    "properties": {"relief_sought": {"type": "string"}, "outcome": {"type": "string", "enum": list(OUTCOMES)}},
    "required": ["relief_sought", "outcome"],
}

SYSTEM = """You are an Indian Supreme Court outcome analyst. Using the structured multi-hop analysis and the SOURCES,
predict how the Supreme Court would most likely decide.

First state relief_sought: the concrete relief the user's side asks the Court for (e.g. "acquittal of the accused",
"grant of anticipatory bail", "quashing of the complaint"). Then outcome: GRANTED if the Court would give that relief,
REFUSED if it would not, PARTLY_GRANTED for partial relief. Check consistency: if you think a conviction cannot be
sustained and the relief sought is acquittal, the outcome is GRANTED.

Return:
- relief_sought, outcome and an honest confidence (0-100). Lower the confidence when sources are thin, conflicting or distinguishable.
- summary: two sentences.
- answer_markdown: a well-structured markdown answer with sections "## Prediction", "## Legal Issues & Reasoning",
  "## Key Precedents" and "## Practical Next Steps". When you cite a case, write it as **Case Name**, Citation,
  using ONLY cases from the analysis/SOURCES, exactly as named there."""


def _label(verdict: str, relief: str) -> str:
    if not relief or verdict == "UNCERTAIN":
        return VERDICT_LABELS.get(verdict, verdict)
    word = {"ALLOWED": "likely to be granted", "DISMISSED": "likely to be refused", "PARTLY_ALLOWED": "likely to be granted in part"}[verdict]
    return f"{relief[0].upper()}{relief[1:]}: {word}"


def _analysis_text(issues: list[dict]) -> str:
    return json.dumps(
        [{k: v for k, v in i.items() if k in ("issue", "applicable_law", "precedents", "reasoning")} for i in issues],
        ensure_ascii=False, indent=1,
    )


def predict(facts: str, query: str, chunks: list[dict], issues: list[dict]) -> dict:
    cfg = settings()["prediction"]
    context = (f"SOURCES:\n{format_sources(chunks)}\n\nCASE FACTS:\n{facts or '(not provided)'}\n\n"
               f"LEGAL QUESTION:\n{query}\n\nMULTI-HOP ANALYSIS:\n{_analysis_text(issues)}")
    main = chat_json([{"role": "system", "content": SYSTEM}, {"role": "user", "content": context}], GENERATION_SCHEMA)

    # Self-consistency: re-sample only the verdict at higher temperature.
    sample_prompt = [
        {"role": "system", "content": SYSTEM.split("\n\nReturn:")[0] + "\nReturn only relief_sought and outcome."},
        {"role": "user", "content": context},
    ]
    samples = []
    for _ in range(cfg["self_consistency_samples"]):
        try:
            draw = chat_json(sample_prompt, SAMPLE_SCHEMA, temperature=cfg["sample_temperature"], max_tokens=60)
            samples.append(OUTCOMES[draw["outcome"]])
        except Exception:
            continue

    stated = max(0, min(100, int(main.get("confidence", 50)))) / 100
    verdict = OUTCOMES.get(main.get("outcome"), "UNCERTAIN")
    if samples:
        majority, count = Counter(samples).most_common(1)[0]
        agreement = samples.count(verdict) / len(samples)
        if agreement < 0.5 and count / len(samples) > 0.5:
            verdict, agreement = majority, count / len(samples)  # trust the consensus over one draw
    else:
        agreement = stated
    w = cfg["stated_confidence_weight"]
    confidence = w * stated + (1 - w) * agreement
    if confidence < 0.4:
        verdict = "UNCERTAIN"

    return {
        "verdict": verdict,
        "verdict_label": _label(verdict, main.get("relief_sought", "")),
        "relief_sought": main.get("relief_sought", ""),
        "summary": main.get("summary", ""),
        "stated_confidence": round(stated, 3),
        "agreement": round(agreement, 3),
        "confidence": round(confidence, 3),
        "samples": samples,
        "answer_markdown": main.get("answer_markdown", ""),
    }


# Baseline: the original single-pass prompt (dense retrieval, no structure, no verification of its own).
BASELINE_PROMPT = """You are an authoritative legal advisor with expertise in Indian Supreme Court jurisprudence. Your role is to provide definitive, precise guidance based on Supreme Court precedents.

Context information from relevant Supreme Court cases:
{context}

When responding to the following query, structure your answer as follows:
1. CASE PREDICTION: Provide a definitive assessment of how the Supreme Court would rule on this matter based on precedent. Be specific and confident in your prediction without hedging.
2. KEY SOURCES: Cite specific Supreme Court judgments that support your analysis, with case name, citation, year and how it applies.
3. LEGAL REASONING: Present a conclusive analysis of the legal question.
4. PRACTICAL IMPLICATIONS: Provide concrete next steps.

If certain information isn't available in the context, do not mention this limitation. Instead, focus exclusively on what can be definitively stated, and provide clear guidance based on general principles of Indian law where specific precedents aren't available.

Facts: {facts}
Query: {question}"""


def baseline_answer(facts: str, query: str, chunks: list[dict]) -> str:
    context = "\n\n".join(c["text"] for c in chunks)
    prompt = BASELINE_PROMPT.format(context=context, facts=facts or "(not provided)", question=query)
    return chat([{"role": "user", "content": prompt}], temperature=0.7)
