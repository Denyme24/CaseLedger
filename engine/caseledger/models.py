"""Shared embedding / reranking models (fastembed, ONNX, cached under config/embeddings/models)."""
import threading
from functools import lru_cache

from caseledger.config import repo_path, settings


def _cache() -> str:
    return str(repo_path(settings()["embeddings"]["cache_dir"]))


@lru_cache
def dense():
    from fastembed import TextEmbedding
    return TextEmbedding(settings()["embeddings"]["dense"], cache_dir=_cache())


@lru_cache
def sparse():
    from fastembed import SparseTextEmbedding
    return SparseTextEmbedding(settings()["embeddings"]["sparse"], cache_dir=_cache())


@lru_cache
def reranker():
    from fastembed.rerank.cross_encoder import TextCrossEncoder
    return TextCrossEncoder(settings()["embeddings"]["reranker"], cache_dir=_cache())


_lock = threading.Lock()


def warmup():
    """Load all ONNX models once, serially (lazy loading from concurrent requests races)."""
    with _lock:
        dense(), sparse(), reranker()


def rerank(query: str, texts: list[str]) -> list[float]:
    if not texts:
        return []
    return list(reranker().rerank(query, texts))
