"""llama.cpp embedding (`--embeddings`) and rerank (`--rerank`) adapters."""

from __future__ import annotations

import math

from app.errors import ProviderResponseError
from app.providers.base import Kind, ProviderHealth
from app.providers.http import JsonHttp

EMBED_BATCH = 16


def l2_normalize(vec: list[float]) -> list[float]:
    norm = math.sqrt(sum(x * x for x in vec))
    return [x / norm for x in vec] if norm > 0 else vec


class LlamaCppEmbedder:
    """POST /v1/embeddings (OpenAI shape: data[i].embedding). Vectors are L2-normalised."""

    name = "llamacpp"
    kind: Kind = "real"

    def __init__(self, base_url: str, model: str, timeout_s: float) -> None:
        self.model = model
        self.dim: int | None = None
        self._http = JsonHttp(self.name, base_url, timeout_s)

    async def embed(self, texts: list[str]) -> list[list[float]]:
        out: list[list[float]] = []
        for i in range(0, len(texts), EMBED_BATCH):
            batch = texts[i : i + EMBED_BATCH]
            data = await self._http.post("/v1/embeddings", {"model": self.model, "input": batch, "encoding_format": "float"})
            try:
                rows = sorted(data["data"], key=lambda r: r.get("index", 0))
                vectors = [[float(x) for x in r["embedding"]] for r in rows]
            except (KeyError, TypeError, ValueError) as exc:
                raise ProviderResponseError(self.name, "response has no data[i].embedding") from exc
            if len(vectors) != len(batch) or not vectors or len({len(v) for v in vectors}) != 1:
                raise ProviderResponseError(self.name, "embedding count or dimension mismatch")
            out.extend(l2_normalize(v) for v in vectors)
        if out:
            self.dim = len(out[0])
        return out

    async def health(self) -> ProviderHealth:
        return await self._http.health("/health")

    async def aclose(self) -> None:
        await self._http.aclose()


class LlamaCppReranker:
    """POST /v1/rerank (llama.cpp / Jina shape: results[{index, relevance_score}])."""

    name = "llamacpp"
    kind: Kind = "real"

    def __init__(self, base_url: str, model: str, timeout_s: float) -> None:
        self.model = model
        self._http = JsonHttp(self.name, base_url, timeout_s)

    async def rerank(self, query: str, docs: list[str]) -> list[float]:
        if not docs:
            return []
        data = await self._http.post("/v1/rerank", {"model": self.model, "query": query, "documents": docs, "top_n": len(docs)})
        scores = [0.0] * len(docs)
        try:
            for r in data["results"]:
                scores[int(r["index"])] = float(r["relevance_score"])
        except (KeyError, TypeError, ValueError, IndexError) as exc:
            raise ProviderResponseError(self.name, "response has no results[{index, relevance_score}]") from exc
        return scores

    async def health(self) -> ProviderHealth:
        return await self._http.health("/health")

    async def aclose(self) -> None:
        await self._http.aclose()
