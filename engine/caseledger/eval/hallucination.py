"""Citation-grounding comparison: baseline single-pass RAG vs the CaseLedger pipeline.

Runs each query in both modes through the pipeline service, lets the same independent
verifier label every citation, and reports the share of citations that could not be
grounded in the knowledge base.

    python -m caseledger.eval.hallucination [--limit N]
"""
import argparse
import json
import time

import httpx

from caseledger.config import ROOT, settings

QUERIES = [
    ("Accused convicted under Section 302 IPC solely on circumstantial evidence; two witnesses last saw him with the "
     "deceased the evening before the body was found; no weapon recovered; weak motive.",
     "Can the conviction on the last-seen theory alone be sustained?"),
    ("A cheque was dishonoured for insufficient funds; the statutory notice sent by registered post to the correct "
     "address returned unclaimed; complaint filed under Section 138 NI Act; drawer seeks quashing.",
     "Is the Section 138 complaint maintainable when the notice was returned unclaimed?"),
    ("The husband's married sister living in another city is named in an FIR under Section 498A IPC and the Dowry "
     "Prohibition Act with only general, omnibus allegations.",
     "Should she be granted anticipatory bail or have the proceedings quashed against her?"),
    ("A government employee was dismissed after a departmental inquiry in which he was not given copies of the "
     "documents relied upon or an opportunity to cross-examine witnesses.",
     "Is the dismissal liable to be set aside for violation of natural justice?"),
    ("The conviction rests mainly on a dying declaration recorded by a police officer; no doctor certified that the "
     "deceased was in a fit state of mind.",
     "Can the conviction rest solely on this dying declaration?"),
]


def run(limit: int):
    port = settings()["services"]["pipeline_port"]
    rows = []
    for facts, query in QUERIES[:limit]:
        for mode in ("baseline", "caseledger"):
            t = time.time()
            r = httpx.post(f"http://127.0.0.1:{port}/api/research",
                           json={"facts": facts, "query": query, "mode": mode}, timeout=900)
            r.raise_for_status()
            d = r.json()
            s = d["verification_summary"]
            rows.append({"query": query, "mode": mode, **s, "seconds": round(time.time() - t, 1),
                         "citations": [{k: c[k] for k in ("case_name", "citation", "status")} for c in d["citations"]]})
            print(f"{mode:10s} total={s['total']} verified={s['verified']} unverified={s['unverified']} "
                  f"fabricated={s['fabricated']}  | {query[:60]}")

    print("\nmode        citations  verified  unverified  fabricated  ungrounded%")
    summary = {}
    for mode in ("baseline", "caseledger"):
        m = [r for r in rows if r["mode"] == mode]
        tot = sum(r["total"] for r in m)
        v, u, f = (sum(r[k] for r in m) for k in ("verified", "unverified", "fabricated"))
        ungrounded = (u + f) / tot if tot else 0.0
        summary[mode] = {"citations": tot, "verified": v, "unverified": u, "fabricated": f, "ungrounded_rate": ungrounded}
        print(f"{mode:10s}  {tot:9d}  {v:8d}  {u:10d}  {f:10d}  {ungrounded:10.0%}")

    out = ROOT / "data" / "eval"
    out.mkdir(parents=True, exist_ok=True)
    (out / "hallucination.json").write_text(json.dumps({"summary": summary, "runs": rows}, indent=1))
    print(f"\nsaved {out / 'hallucination.json'}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=len(QUERIES))
    run(parser.parse_args().limit)
