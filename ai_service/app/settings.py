"""Service configuration from environment variables (see README env table)."""

from __future__ import annotations

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=None, extra="ignore", case_sensitive=False)

    # Provider selection (resolved once at startup by the registry).
    ai_llm_provider: str = "mock"
    ai_embed_provider: str = "mock"
    ai_rerank_provider: str = "mock"
    ai_ocr_provider: str = "mock"

    # Resilience policy (design 3b item 6).
    ai_timeout_s: float = Field(15.0, gt=0)
    ai_retries: int = Field(1, ge=0, le=5)
    ai_fallback_to_mock: bool = True
    ai_request_budget_s: float = Field(40.0, gt=0)
    ai_retry_backoff_s: float = Field(0.25, ge=0)

    # llama.cpp servers (docker compose profile `llm`).
    llamacpp_chat_url: str = "http://llamacpp-chat:8080"
    llamacpp_embed_url: str = "http://llamacpp-embed:8080"
    llamacpp_rerank_url: str = "http://llamacpp-rerank:8080"
    llm_model: str = "qwen2.5-1.5b-instruct-q4_k_m"
    embed_model: str = "bge-m3-q8_0"
    rerank_model: str = "bge-reranker-v2-m3-q8_0"

    # Any OpenAI-compatible chat endpoint (base URL ending in /v1).
    openai_compat_url: str = ""
    openai_compat_api_key: str = ""
    openai_compat_model: str = ""

    # Generation.
    ai_llm_temperature: float = Field(0.2, ge=0, le=2)
    ai_llm_max_tokens: int = Field(700, gt=0)
    ai_embed_dim: int = Field(384, ge=8)

    # OCR / documents.
    tesseract_lang: str = "vie+eng"
    tesseract_cmd: str = ""
    ai_max_upload_mb: float = Field(10.0, gt=0)

    # Observability.
    ai_audit_size: int = Field(500, ge=1)
    ai_log_level: str = "INFO"
