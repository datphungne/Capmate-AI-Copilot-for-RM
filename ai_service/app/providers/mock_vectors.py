"""Mock embedding and rerank providers: deterministic, offline, and meaningful enough for retrieval."""

from __future__ import annotations

import hashlib
import math
from collections import Counter

from app.providers.base import Kind, ProviderHealth
from app.providers.llamacpp_vectors import l2_normalize
from app.rag.tokens import terms

BIGRAM_WEIGHT = 1.5


def _bucket(feature: str, dim: int) -> tuple[int, float]:
    digest = hashlib.blake2b(feature.encode("utf-8"), digest_size=8).digest()
    value = int.from_bytes(digest, "big")
    return value % dim, (1.0 if (value >> 63) & 1 else -1.0)


class HashingEmbedder:
    """Signed feature hashing of accent-folded syllables and bigrams, sub-linear tf, L2-normalised."""

    name = "mock"
    kind: Kind = "mock"

    def __init__(self, dim: int = 384) -> None:
        self.dim: int | None = dim
        self._dim = dim
        self.model = f"hashing-{dim}"

    def embed_one(self, text: str) -> list[float]:
        vec = [0.0] * self._dim
        for feature, count in Counter(terms(text)).items():
            idx, sign = _bucket(feature, self._dim)
            weight = (1 + math.log(count)) * (BIGRAM_WEIGHT if "_" in feature else 1.0)
            vec[idx] += sign * weight
        return l2_normalize(vec)

    async def embed(self, texts: list[str]) -> list[list[float]]:
        return [self.embed_one(t) for t in texts]

    async def health(self) -> ProviderHealth:
        return ProviderHealth(True, "ok")


class LexicalReranker:
    """BM25-style overlap between query terms and each document, scaled to 0..1."""

    name = "mock"
    kind: Kind = "mock"
    model = "bm25-lexical"
    k1 = 1.2
    b = 0.75

    async def rerank(self, query: str, docs: list[str]) -> list[float]:
        if not docs:
            return []
        doc_terms = [Counter(terms(d)) for d in docs]
        avg_len = sum(sum(c.values()) for c in doc_terms) / len(docs) or 1.0
        q_terms = set(terms(query))
        raw: list[float] = []
        for counts in doc_terms:
            length = sum(counts.values())
            score = 0.0
            for t in q_terms:
                tf = counts.get(t, 0)
                if not tf:
                    continue
                df = sum(1 for c in doc_terms if t in c)
                idf = math.log(1 + (len(docs) - df + 0.5) / (df + 0.5))
                score += idf * tf * (self.k1 + 1) / (tf + self.k1 * (1 - self.b + self.b * length / avg_len))
            raw.append(score)
        top = max(raw)
        return [s / top if top > 0 else 0.0 for s in raw]

    async def health(self) -> ProviderHealth:
        return ProviderHealth(True, "ok")
