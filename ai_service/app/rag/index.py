"""In-memory cosine index (vectors are L2-normalised, so cosine = dot product)."""

from __future__ import annotations

from dataclasses import dataclass

from app.rag.chunker import Chunk


@dataclass(frozen=True)
class Hit:
    chunk: Chunk
    score: float


class VectorIndex:
    def __init__(self, embedder_key: str, chunks: list[Chunk], vectors: list[list[float]]) -> None:
        if len(chunks) != len(vectors):
            raise ValueError("one vector per chunk is required")
        dims = {len(v) for v in vectors}
        if len(dims) > 1:
            raise ValueError("all vectors must have the same dimension")
        self.embedder_key = embedder_key
        self.dim = dims.pop() if dims else 0
        self._chunks = chunks
        self._vectors = vectors

    def __len__(self) -> int:
        return len(self._chunks)

    def matches(self, embedder_key: str, dim: int) -> bool:
        """An index is reusable only for the same embedder and the same vector dimension."""
        return self.embedder_key == embedder_key and self.dim == dim

    def search(self, query: list[float], top_k: int, exclude_sources: frozenset[str] = frozenset()) -> list[Hit]:
        if len(query) != self.dim:
            raise ValueError(f"query dimension {len(query)} != index dimension {self.dim}")
        scored = [
            Hit(chunk, sum(a * b for a, b in zip(query, vec, strict=True)))
            for chunk, vec in zip(self._chunks, self._vectors, strict=True)
            if chunk.source not in exclude_sources
        ]
        scored.sort(key=lambda h: (-h.score, h.chunk.id))
        return scored[:top_k]
