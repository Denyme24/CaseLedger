"""Offline knowledge base build: corpus -> rationale/metadata chunks -> Qdrant (dense + BM25).

    python -m caseledger.ingest.build_index
"""
import json
import shutil
import time

from qdrant_client import QdrantClient, models as qm

from caseledger import models
from caseledger.config import path, settings
from caseledger.corpus import build_catalog, chunk_doc, load_docs, primary_citation

COLLECTION = "caseledger"
BATCH = 64


def embed_text(doc: dict, chunk: dict) -> str:
    # Contextual header so each chunk carries case identity into both indexes.
    return f"{doc['case_name']} ({doc.get('year') or 'n.d.'}) [{chunk['role']}]\n{chunk['text']}"


def main():
    docs = load_docs()
    if not docs:
        raise SystemExit("No judgments in corpus. Run `python -m caseledger.ingest.scrape` first.")

    catalog = build_catalog(docs)
    path("catalog").parent.mkdir(parents=True, exist_ok=True)
    path("catalog").write_text(json.dumps(catalog, ensure_ascii=False, indent=1))
    print(f"catalog: {len(catalog)} cases -> {path('catalog')}")

    records = []
    for d in docs:
        for i, c in enumerate(chunk_doc(d)):
            records.append({
                "text": embed_text(d, c),
                "payload": {
                    "doc_id": d["doc_id"], "chunk": i, "role": c["role"], "text": c["text"],
                    "case_name": d["case_name"], "citation": primary_citation(d), "year": d.get("year"),
                    "url": d["url"], "outcome": d.get("outcome"),
                },
            })
    print(f"chunks: {len(records)} from {len(docs)} judgments")

    # Build into a side directory and swap at the end so running services keep working.
    qdir = path("qdrant_dir")
    build_dir = qdir.with_name(qdir.name + ".building")
    if build_dir.exists():
        shutil.rmtree(build_dir)
    client = QdrantClient(path=str(build_dir))
    dim = len(next(iter(models.dense().embed(["probe"]))))
    client.create_collection(
        COLLECTION,
        vectors_config={"dense": qm.VectorParams(size=dim, distance=qm.Distance.COSINE)},
        sparse_vectors_config={"bm25": qm.SparseVectorParams(modifier=qm.Modifier.IDF)},
    )

    t0 = time.time()
    for start in range(0, len(records), BATCH):
        batch = records[start:start + BATCH]
        texts = [r["text"] for r in batch]
        dense = list(models.dense().embed(texts))
        sparse = list(models.sparse().embed(texts))
        client.upsert(COLLECTION, points=[
            qm.PointStruct(
                id=start + j,
                vector={"dense": dense[j].tolist(),
                        "bm25": qm.SparseVector(indices=sparse[j].indices.tolist(), values=sparse[j].values.tolist())},
                payload=r["payload"],
            )
            for j, r in enumerate(batch)
        ])
        print(f"  indexed {min(start + BATCH, len(records))}/{len(records)} ({time.time() - t0:.0f}s)", end="\r")
    total = client.count(COLLECTION).count
    client.close()
    if qdir.exists():
        shutil.rmtree(qdir)
    build_dir.rename(qdir)
    print(f"\ndone: {total} points in {qdir} (restart services to pick it up)")


if __name__ == "__main__":
    main()
