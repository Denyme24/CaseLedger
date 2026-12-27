# CaseLedger

**Verified Citation and Outcome Intelligence for Indian Case Law**

General-purpose LLMs hallucinate on verifiable legal questions at high rates, and retrieval alone does not guarantee
that a cited precedent exists or supports the proposition it is cited for. CaseLedger is an evidence-grounded research
pipeline for Indian Supreme Court case law: it retrieves relevant precedents, reasons over them in explicit hops,
predicts the outcome with a calibrated confidence score, and independently verifies every citation against the source
judgments. Everything runs locally - no cloud API keys.

## Architecture

```
            Offline knowledge base                              Online pipeline  (engine/services/pipeline_api.py :9000)
 ┌──────────────────────────────────────────┐        User input: case facts + legal question
 │ Indian Kanoon crawler (SC judgments)     │                        │
 │   engine/caseledger/ingest/scrape.py     │        1. Hybrid retrieval: dense (bge-small) + BM25,
 │ Rationale & metadata extraction          │──────▶    RRF fusion, cross-encoder rerank
 │   rhetorical-role chunks, rationale      │           engine/caseledger/retrieval/hybrid.py
 │   record, citations, bench, statutes     │        2. Multi-hop prompting: issues → law → precedents → reasoning
 │ Vector + lexical DB (embedded Qdrant)    │           engine/caseledger/reasoning/multihop.py
 │   engine/caseledger/ingest/build_index.py│        3. LLM generation: verdict + confidence
 └──────────────────────────────────────────┘           (self-consistency sampling) reasoning/predict.py
                      │ ground truth                                  │
                      └──────────────────────▶ 4. Citation verification microservice (:9100)
                                                  engine/caseledger/verification/verifier.py
                                                  VERIFIED / UNVERIFIED / FABRICATED
                                                              │
                                     Final response: verdict + confidence + citation status
```

| Component | Tech | Port |
|---|---|---|
| `frontend/` | Next.js 15, React 19, Tailwind | 3000 |
| `backend/` | Go (Gin) API gateway, auth, PDF parsing | 8000 |
| `engine/services/pipeline_api.py` | FastAPI - retrieval, reasoning, prediction | 9000 |
| `engine/services/verifier_api.py` | FastAPI - decoupled citation verification | 9100 |
| `engine/services/analyzer_api.py` | FastAPI - Q&A over an uploaded PDF | 9001 |
| Local LLM | Ollama, `qwen2.5:7b-instruct` | 11434 |

### How each stage works

- **Knowledge base.** A robots.txt-respecting, rate-limited crawler pulls Supreme Court judgments from Indian Kanoon
  across 30 legal topics. Indian Kanoon tags paragraphs with rhetorical roles (Facts, Issue, arguments, Precedent,
  Statute, court's reasoning, Conclusion); chunks are cut along these roles, procedural boilerplate is dropped, and each
  judgment gets an extra *rationale record* (facts + issues + statutes + holding). Metadata: case name, date, bench,
  author, equivalent citations, statutes, cited cases, and a heuristic outcome label.
- **Hybrid retrieval.** Dense and BM25 sparse vectors live in one embedded Qdrant collection; results are fused with
  reciprocal-rank fusion, reranked by a cross-encoder and diversified (max 2 chunks per judgment).
- **Multi-hop reasoning.** The model must identify issues, map them to provisions, attach precedents *from the
  retrieved sources only* (by source id), and apply them - returned as structured JSON.
- **Prediction + confidence.** The model states the relief sought, whether it would be granted, and its confidence;
  the verdict is then re-sampled N times at higher temperature, giving a base score of
  `w · stated + (1 − w) · agreement`. Once the verifier has reported, the base is discounted by *citation grounding*
  (each cited case scores 1 if VERIFIED, `u` if UNVERIFIED, 0 if FABRICATED; grounding is the mean):
  `confidence = base · (f + (1 − f) · grounding)`. A final confidence under 0.4 is reported as UNCERTAIN.
  `w`, `u` and `f` are hand-set in `config/engine/settings.yaml → prediction`.
- **Citation verification** (separate service, audits any text): extracts every cited case (structured claims + LLM
  extraction + reporter-citation regex) → matches it against the knowledge base by citation or party names →
  reranks passages of the matched judgment against the cited proposition → LLM entailment judge.
  - **VERIFIED** - judgment is in the knowledge base and supports the proposition.
  - **UNVERIFIED** - judgment exists but does not support it (or the citation string is wrong), or it is a real case
    known only because knowledge-base judgments cite or mention it, so its text cannot be checked.
  - **FABRICATED** - found nowhere in the knowledge base: not a judgment in it, and not cited or mentioned by any
    judgment in it. This is "ungroundable in our corpus", not proof the case does not exist; the bigger the corpus,
    the closer the two become.
- **Baseline mode** (`"mode": "baseline"`) reproduces the original single-pass RAG (dense only, "be definitive"
  prompt) and runs the same verifier, for hallucination comparisons.

## Setup (macOS, Apple silicon, 16 GB RAM)

```bash
scripts/setup.sh        # brew tools, Python venvs, npm/go deps, pulls the LLM, scrapes + indexes the corpus
scripts/start.sh        # starts everything; open http://localhost:3000/research
scripts/stop.sh
```

All configuration and downloaded models live in [`config/`](config/README.md). Re-build the knowledge base with:

```bash
cd engine
.venv/bin/python -m caseledger.ingest.scrape --max-docs 600 --pages 2   # resumable
.venv/bin/python -m caseledger.ingest.build_index                       # then restart services
```

## API

`POST http://localhost:8000/api/research` (gateway) → pipeline.

```json
{ "facts": "…", "query": "…", "mode": "caseledger", "filters": { "year_from": 2000 } }
```

Response: `retrieval.chunks`, `analysis.issues`, `prediction {verdict, verdict_label, confidence, base_confidence,
stated_confidence, agreement, grounding, samples}`, `answer_markdown`, `citations[] {status, matched_case, evidence, explanation}`,
`verification_summary`, `timings_ms`. Interactive docs at `http://127.0.0.1:9000/docs` and `:9100/docs`.

## Status

Implemented: corpus crawler, rationale/metadata extraction, hybrid retrieval with reranking, multi-hop reasoning,
verdict + self-consistency confidence, the decoupled citation verifier, baseline comparison mode, Go gateway, research UI.

Next: fit the confidence weighting / temperature scaling on held-out judgments and report Expected Calibration Error;
retrieval precision benchmark (dense vs hybrid vs hybrid + rerank); hallucination-rate evaluation over a fixed query
set; larger corpus (ILDC); containerised deployment.

## License

MIT
