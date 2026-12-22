"""Provider registry: resolves every capability from the environment once, at startup (fail fast)."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from app.errors import ConfigError
from app.providers.base import EmbeddingProvider, LLMProvider, OCRProvider, Reranker
from app.providers.llamacpp_vectors import LlamaCppEmbedder, LlamaCppReranker
from app.providers.llm_openai import LlamaCppLLM, OpenAICompatLLM
from app.providers.mock_llm import MockLLM
from app.providers.mock_vectors import HashingEmbedder, LexicalReranker
from app.providers.ocr import FixtureOCR, TesseractOCR
from app.providers.resilience import Policy, Resilient
from app.settings import Settings


def _pick(env: str, value: str, choices: dict[str, Callable[[], Any]]) -> Any:
    factory = choices.get(value.strip().lower())
    if factory is None:
        raise ConfigError(f"Unknown {env}={value!r}; expected one of {sorted(choices)}")
    return factory()


def _openai_compat(s: Settings) -> OpenAICompatLLM:
    if not s.openai_compat_url or not s.openai_compat_model:
        raise ConfigError("AI_LLM_PROVIDER=openai_compat requires OPENAI_COMPAT_URL and OPENAI_COMPAT_MODEL")
    return OpenAICompatLLM(s.openai_compat_url, s.openai_compat_model, s.ai_timeout_s, s.openai_compat_api_key)


@dataclass
class Providers:
    llm: Resilient[LLMProvider]
    embedder: Resilient[EmbeddingProvider]
    reranker: Resilient[Reranker] | None
    ocr: Resilient[OCRProvider]

    def all(self) -> dict[str, Resilient[Any] | None]:
        return {"llm": self.llm, "embeddings": self.embedder, "rerank": self.reranker, "ocr": self.ocr}

    async def aclose(self) -> None:
        for wrapper in self.all().values():
            close = getattr(wrapper.primary, "aclose", None) if wrapper else None
            if close is not None:
                await close()


def build_providers(s: Settings) -> Providers:
    policy = Policy(s.ai_timeout_s, s.ai_retries, s.ai_fallback_to_mock, s.ai_retry_backoff_s)
    llm = _pick(
        "AI_LLM_PROVIDER",
        s.ai_llm_provider,
        {
            "mock": MockLLM,
            "llamacpp": lambda: LlamaCppLLM(s.llamacpp_chat_url, s.llm_model, s.ai_timeout_s),
            "openai_compat": lambda: _openai_compat(s),
        },
    )
    embedder = _pick(
        "AI_EMBED_PROVIDER",
        s.ai_embed_provider,
        {
            "mock": lambda: HashingEmbedder(s.ai_embed_dim),
            "llamacpp": lambda: LlamaCppEmbedder(s.llamacpp_embed_url, s.embed_model, s.ai_timeout_s),
        },
    )
    reranker = _pick(
        "AI_RERANK_PROVIDER",
        s.ai_rerank_provider,
        {
            "mock": LexicalReranker,
            "llamacpp": lambda: LlamaCppReranker(s.llamacpp_rerank_url, s.rerank_model, s.ai_timeout_s),
            "none": lambda: None,
        },
    )
    ocr = _pick(
        "AI_OCR_PROVIDER",
        s.ai_ocr_provider,
        {"mock": FixtureOCR, "tesseract": lambda: TesseractOCR(s.tesseract_lang, s.tesseract_cmd)},
    )
    return Providers(
        llm=Resilient("llm", llm, MockLLM(), policy),
        embedder=Resilient("embeddings", embedder, HashingEmbedder(s.ai_embed_dim), policy),
        reranker=Resilient("rerank", reranker, LexicalReranker(), policy) if reranker is not None else None,
        ocr=Resilient("ocr", ocr, FixtureOCR(), policy),
    )
