"""Shared fixtures. Every test runs offline: mock providers, or the fake llama.cpp server on localhost."""

from __future__ import annotations

import os
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Any

import pytest
from fastapi.testclient import TestClient

for _key in [k for k in os.environ if k.startswith(("AI_", "LLAMACPP_", "LLM_", "EMBED_", "RERANK_", "OPENAI_COMPAT_", "TESSERACT_"))]:
    if _key != "LLAMACPP_URL":
        os.environ.pop(_key)

from app.context.loader import ContextStore  # noqa: E402
from app.context.models import CaseContext  # noqa: E402
from app.main import create_app  # noqa: E402
from app.settings import Settings  # noqa: E402
from tests.fake_llamacpp import FakeLlamaServer  # noqa: E402

FAST_REAL = {"ai_timeout_s": 2.0, "ai_retries": 1, "ai_retry_backoff_s": 0.0}


@pytest.fixture
def make_client() -> Callable[..., Any]:
    @contextmanager
    def factory(**overrides: Any) -> Iterator[TestClient]:
        with TestClient(create_app(Settings(**overrides))) as client:
            yield client

    return factory


@pytest.fixture
def client(make_client: Callable[..., Any]) -> Iterator[TestClient]:
    with make_client() as c:
        yield c


@pytest.fixture(scope="session")
def fake_llama_server() -> Iterator[FakeLlamaServer]:
    server = FakeLlamaServer().start()
    yield server
    server.stop()


@pytest.fixture
def llama(fake_llama_server: FakeLlamaServer) -> Iterator[FakeLlamaServer]:
    fake_llama_server.state.reset()
    yield fake_llama_server
    fake_llama_server.state.reset()


def real_settings(url: str, **overrides: Any) -> dict[str, Any]:
    """Settings pointing every llama.cpp capability at `url`, with short timeouts for tests."""
    return {
        "ai_llm_provider": "llamacpp",
        "ai_embed_provider": "llamacpp",
        "ai_rerank_provider": "llamacpp",
        "llamacpp_chat_url": url,
        "llamacpp_embed_url": url,
        "llamacpp_rerank_url": url,
        **FAST_REAL,
        **overrides,
    }


@pytest.fixture
def real_client(make_client: Callable[..., Any], llama: FakeLlamaServer) -> Iterator[TestClient]:
    with make_client(**real_settings(llama.url)) as c:
        yield c


@pytest.fixture(scope="session")
def contexts() -> ContextStore:
    return ContextStore()


@pytest.fixture
def ctx_of(contexts: ContextStore) -> Callable[..., CaseContext]:
    def load(case_id: str, **updates: Any) -> CaseContext:
        ctx = contexts.load(case_id)
        return ctx.model_copy(update=updates) if updates else ctx

    return load
