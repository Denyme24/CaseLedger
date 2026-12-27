"""Stage 1 - Hybrid retrieval: dense (bge-small) + lexical (BM25), fused with RRF,
then reranked with a cross-encoder. `dense_only` is the baseline used for comparison."""
import threading

from qdrant_client import QdrantClient, models as qm

from caseledger import models
from caseledger.config import path, settings
from caseledger.ingest.build_index import COLLECTION


_client: QdrantClient | None = None
_client_lock = threading.Lock()


def client() -> QdrantClient:
    # Embedded Qdrant allows one client per storage folder; requests run on a threadpool.
    global _client
    with _client_lock:
        if _client is None:
            _client = QdrantClient(path=str(path("qdrant_dir")))
    return _client


def _filter(year_from: int | None, year_to: int | None) -> qm.Filter | None:
    if not year_from and not year_to:
        return None
    return qm.Filter(must=[qm.FieldCondition(key="year", range=qm.Range(gte=year_from, lte=year_to))])


def _to_chunk(point, score: float) -> dict:
    p = point.payload
    return {
        "doc_id": p["doc_id"], "case_name": p["case_name"], "citation": p["citation"], "year": p.get("year"),
        "role": p["role"], "text": p["text"], "url": p["url"], "score": round(float(score), 4),
    }


def _diversify(chunks: list[dict], k: int, per_doc: int = 2) -> list[dict]:
    out, seen = [], {}
    for c in chunks:
        if seen.get(c["doc_id"], 0) < per_doc:
            out.append(c)
            seen[c["doc_id"]] = seen.get(c["doc_id"], 0) + 1
        if len(out) == k:
            break
    return out


def hybrid_search(query: str, *, year_from: int | None = None, year_to: int | None = None) -> list[dict]:
    cfg = settings()["retrieval"]
    dense_vec = next(iter(models.dense().query_embed([query]))).tolist()
    sparse = next(iter(models.sparse().query_embed([query])))
    flt = _filter(year_from, year_to)

    fused = client().query_points(
        COLLECTION,
        prefetch=[
            qm.Prefetch(query=dense_vec, using="dense", limit=cfg["dense_candidates"], filter=flt),
            qm.Prefetch(query=qm.SparseVector(indices=sparse.indices.tolist(), values=sparse.values.tolist()),
                        using="bm25", limit=cfg["sparse_candidates"], filter=flt),
        ],
        query=qm.FusionQuery(fusion=qm.Fusion.RRF),
        limit=cfg["rerank_candidates"],
        with_payload=True,
    ).points

    candidates = [_to_chunk(p, p.score) for p in fused]
    scores = models.rerank(query, [f"{c['case_name']}. {c['text']}" for c in candidates])
    for c, s in zip(candidates, scores):
        c["score"] = round(float(s), 4)
    candidates.sort(key=lambda c: c["score"], reverse=True)
    return _diversify(candidates, cfg["top_k"])


def dense_only(query: str, k: int = 5, *, year_from: int | None = None, year_to: int | None = None) -> list[dict]:
    dense_vec = next(iter(models.dense().query_embed([query]))).tolist()
    points = client().query_points(COLLECTION, query=dense_vec, using="dense", limit=k,
                                   query_filter=_filter(year_from, year_to), with_payload=True).points
    return [_to_chunk(p, p.score) for p in points]


def stats() -> dict:
    return {"chunks": client().count(COLLECTION).count}
