"""Knowledge retrieval: curated Markdown corpus -> chunks -> embeddings index -> optional rerank.

The index is keyed by the embedder that produced the query vector. If the serving embedder changes (real ->
mock fallback, another model) or its dimension changes, the corpus is re-embedded with that same embedder,
so query and corpus vectors always live in one space.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from pathlib import Path

from app.errors import ProviderError, service_unavailable
from app.providers.base import EmbeddingProvider, Reranker
from app.providers.resilience import Resilient
from app.rag.chunker import Chunk, chunk_markdown
from app.rag.index import Hit, VectorIndex

KNOWLEDGE_DIR = Path(__file__).resolve().parents[1] / "knowledge"
CANDIDATE_FACTOR = 3


@dataclass
class SearchResult:
    hits: list[Hit]
    embedder: str
    reranker: str | None
    degraded: bool = False
    fallback_reasons: list[str] = field(default_factory=list)


def load_corpus(directory: Path = KNOWLEDGE_DIR) -> list[Chunk]:
    chunks: list[Chunk] = []
    for path in sorted(directory.glob("*.md")):
        chunks += chunk_markdown(path.read_text(encoding="utf-8"), source=path.stem)
    return chunks


def _key(provider: EmbeddingProvider) -> str:
    return f"{provider.name}/{provider.model}"


class KnowledgeBase:
    def __init__(self, chunks: list[Chunk], embedder: Resilient[EmbeddingProvider], reranker: Resilient[Reranker] | None) -> None:
        self.chunks = chunks
        self.embedder = embedder
        self.reranker = reranker
        self.rebuilds = 0
        self._indexes: dict[str, VectorIndex] = {}
        self._lock = asyncio.Lock()

    @property
    def sources(self) -> list[str]:
        return sorted({c.source for c in self.chunks})

    async def warm(self) -> None:
        """Build the index at startup when the embedder is local (mock); real embedders are indexed lazily."""
        primary = self.embedder.primary
        if primary.kind == "mock":
            await self._ensure(primary, len((await primary.embed(["warm-up"]))[0]))

    async def _ensure(self, provider: EmbeddingProvider, dim: int) -> VectorIndex:
        key = _key(provider)
        index = self._indexes.get(key)
        if index is not None and index.matches(key, dim):
            return index
        async with self._lock:
            index = self._indexes.get(key)
            if index is not None and index.matches(key, dim):
                return index
            texts = [f"{c.heading}\n{c.text}" for c in self.chunks]
            if provider.kind == "real":
                vectors, _ = await self.embedder.call(provider, lambda p: p.embed(texts))
            else:
                vectors = await provider.embed(texts)
            index = VectorIndex(key, self.chunks, vectors)
            self._indexes[key] = index
            self.rebuilds += 1
            return index

    async def search(self, query: str, top_k: int = 4, exclude_sources: frozenset[str] = frozenset()) -> SearchResult:
        served = await self.embedder.run(lambda p: p.embed([query]))
        provider = self.embedder.provider_named(served.provider)
        qvec = served.value[0]
        result = SearchResult([], served.provider, None, served.degraded, [served.fallback_reason] if served.fallback_reason else [])
        try:
            index = await self._ensure(provider, len(qvec))
        except ProviderError as exc:
            fallback = self.embedder.fallback
            if fallback is None or not self.embedder.policy.fallback_to_mock:
                raise service_unavailable("embeddings", exc.reason) from exc
            qvec = (await fallback.embed([query]))[0]
            index = await self._ensure(fallback, len(qvec))
            result.embedder, result.degraded = fallback.name, True
            result.fallback_reasons.append(exc.reason)
        candidates = index.search(qvec, max(top_k, top_k * CANDIDATE_FACTOR), exclude_sources)
        if self.reranker is not None and candidates:
            ranked = await self.reranker.run(lambda r: r.rerank(query, [f"{h.chunk.heading}\n{h.chunk.text}" for h in candidates]))
            order = sorted(range(len(candidates)), key=lambda i: (-ranked.value[i], i))
            candidates = [Hit(candidates[i].chunk, ranked.value[i]) for i in order]
            result.reranker = ranked.provider
            if ranked.degraded:
                result.degraded = True
                result.fallback_reasons.append(ranked.fallback_reason or "rerank fallback")
        result.hits = candidates[:top_k]
        return result
