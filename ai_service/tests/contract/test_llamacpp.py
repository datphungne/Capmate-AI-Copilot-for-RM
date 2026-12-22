"""Contract: real llama.cpp / OpenAI-compatible adapters against the fake llama-server (same paths and shapes)."""

from __future__ import annotations

import math

import pytest

from app.errors import ProviderResponseError, ProviderUnavailable
from app.providers.base import ChatMessage
from app.providers.llamacpp_vectors import EMBED_BATCH, LlamaCppEmbedder, LlamaCppReranker
from app.providers.llm_openai import LlamaCppLLM, OpenAICompatLLM
from app.providers.mock_llm import MockLLM
from app.providers.resilience import Policy, Resilient
from tests.fake_llamacpp import FakeLlamaServer, free_port

MESSAGES = [ChatMessage("system", "Bạn là trợ lý."), ChatMessage("user", "Xin chào")]


async def _chat(llm: LlamaCppLLM | OpenAICompatLLM, **kwargs: object) -> object:
    try:
        return await llm.chat(MESSAGES, temperature=0.2, max_tokens=64, **kwargs)  # type: ignore[arg-type]
    finally:
        await llm.aclose()


class TestChat:
    async def test_request_shape_and_response_parsing(self, llama: FakeLlamaServer) -> None:
        llama.state.replies.append("Xin chào anh/chị.")
        result = await _chat(LlamaCppLLM(llama.url, "qwen-test", 2), response_format={"type": "json_object"})
        body = llama.state.bodies("/v1/chat/completions")[0]
        assert body == {
            "model": "qwen-test",
            "messages": [{"role": "system", "content": "Bạn là trợ lý."}, {"role": "user", "content": "Xin chào"}],
            "temperature": 0.2,
            "max_tokens": 64,
            "stream": False,
            "response_format": {"type": "json_object"},
        }
        assert result.text == "Xin chào anh/chị."
        assert result.model == "qwen-test" and result.finish_reason == "stop"
        assert result.usage.prompt_tokens == 120 and result.usage.completion_tokens >= 1

    async def test_health_ok_and_loading(self, llama: FakeLlamaServer) -> None:
        llm = LlamaCppLLM(llama.url, "m", 2)
        assert (await llm.health()).reachable
        llama.state.loading = True
        health = await llm.health()
        await llm.aclose()
        assert not health.reachable and "503" in health.detail and "Loading model" in health.detail

    async def test_loading_model_is_retryable(self, llama: FakeLlamaServer) -> None:
        llama.state.loading = True
        with pytest.raises(ProviderUnavailable, match="Loading model"):
            await _chat(LlamaCppLLM(llama.url, "m", 2))

    @pytest.mark.parametrize("status", [500, 502, 429])
    async def test_server_errors_are_retryable(self, llama: FakeLlamaServer, status: int) -> None:
        llama.state.fail_statuses.append(status)
        with pytest.raises(ProviderUnavailable, match=f"HTTP {status}") as err:
            await _chat(LlamaCppLLM(llama.url, "m", 2))
        assert err.value.retryable

    async def test_client_error_is_not_retryable(self, llama: FakeLlamaServer) -> None:
        llama.state.fail_statuses.append(400)
        with pytest.raises(ProviderResponseError, match="HTTP 400") as err:
            await _chat(LlamaCppLLM(llama.url, "m", 2))
        assert not err.value.retryable

    async def test_malformed_json(self, llama: FakeLlamaServer) -> None:
        llama.state.malformed = True
        with pytest.raises(ProviderResponseError, match="malformed JSON"):
            await _chat(LlamaCppLLM(llama.url, "m", 2))

    async def test_empty_completion_rejected(self, llama: FakeLlamaServer) -> None:
        llama.state.replies.append("   ")
        with pytest.raises(ProviderResponseError, match="empty completion"):
            await _chat(LlamaCppLLM(llama.url, "m", 2))

    async def test_timeout(self, llama: FakeLlamaServer) -> None:
        llama.state.latency_s = 0.5
        with pytest.raises(ProviderUnavailable, match="Timeout"):
            await _chat(LlamaCppLLM(llama.url, "m", 0.1))

    async def test_connection_refused(self) -> None:
        with pytest.raises(ProviderUnavailable, match="ConnectError"):
            await _chat(LlamaCppLLM(f"http://127.0.0.1:{free_port()}", "m", 1))
        llm = LlamaCppLLM(f"http://127.0.0.1:{free_port()}", "m", 1)
        health = await llm.health()
        await llm.aclose()
        assert not health.reachable and health.detail.startswith("unreachable")

    async def test_retry_policy_recovers_from_one_5xx(self, llama: FakeLlamaServer) -> None:
        llama.state.fail_statuses.append(503)
        llm = LlamaCppLLM(llama.url, "m", 2)
        resilient = Resilient("llm", llm, MockLLM(), Policy(timeout_s=2, retries=1, backoff_s=0))
        served = await resilient.run(lambda p: p.chat(MESSAGES, temperature=0.2, max_tokens=64))
        await llm.aclose()
        assert served.provider == "llamacpp" and not served.degraded and served.attempts == 2
        assert len(llama.state.bodies("/v1/chat/completions")) == 2


class TestOpenAICompat:
    async def test_path_auth_header_and_health(self, llama: FakeLlamaServer) -> None:
        llm = OpenAICompatLLM(f"{llama.url}/v1", "gpt-compatible", 2, "sk-test")
        assert (await llm.health()).reachable
        result = await _chat(llm)
        assert result.text
        assert llama.state.headers[-1]["authorization"] == "Bearer sk-test"
        assert llama.state.bodies("/v1/chat/completions")[0]["model"] == "gpt-compatible"

    async def test_no_auth_header_without_key(self, llama: FakeLlamaServer) -> None:
        await _chat(OpenAICompatLLM(f"{llama.url}/v1", "m", 2, ""))
        assert "authorization" not in llama.state.headers[-1]


class TestEmbeddings:
    async def test_batches_and_normalises(self, llama: FakeLlamaServer) -> None:
        llama.state.embed_dim = 24
        embedder = LlamaCppEmbedder(llama.url, "e5-test", 2)
        texts = [f"đoạn văn số {i}" for i in range(EMBED_BATCH + 3)]
        vectors = await embedder.embed(texts)
        await embedder.aclose()
        bodies = llama.state.bodies("/v1/embeddings")
        assert [len(b["input"]) for b in bodies] == [EMBED_BATCH, 3]
        assert bodies[0]["model"] == "e5-test" and bodies[0]["encoding_format"] == "float"
        assert len(vectors) == len(texts) and embedder.dim == 24
        assert all(math.isclose(math.sqrt(sum(x * x for x in v)), 1.0, rel_tol=1e-6) for v in vectors)

    async def test_malformed_and_loading(self, llama: FakeLlamaServer) -> None:
        embedder = LlamaCppEmbedder(llama.url, "e5", 2)
        llama.state.malformed = True
        with pytest.raises(ProviderResponseError):
            await embedder.embed(["x"])
        llama.state.malformed = False
        llama.state.loading = True
        with pytest.raises(ProviderUnavailable):
            await embedder.embed(["x"])
        assert not (await embedder.health()).reachable
        await embedder.aclose()


class TestRerank:
    async def test_scores_follow_input_order(self, llama: FakeLlamaServer) -> None:
        reranker = LlamaCppReranker(llama.url, "bge-test", 2)
        docs = ["không liên quan", "giấy tờ thông tư 39", "thông tư khác"]
        scores = await reranker.rerank("giấy tờ thông tư 39", docs)
        assert await reranker.rerank("q", []) == []
        await reranker.aclose()
        body = llama.state.bodies("/v1/rerank")[0]
        assert body == {"model": "bge-test", "query": "giấy tờ thông tư 39", "documents": docs, "top_n": 3}
        assert scores[1] == 1.0 and scores[0] == 0.0 and 0 < scores[2] < 1

    async def test_bad_shape(self, llama: FakeLlamaServer) -> None:
        llama.state.replies.clear()
        llama.state.malformed = True
        reranker = LlamaCppReranker(llama.url, "bge", 2)
        with pytest.raises(ProviderResponseError):
            await reranker.rerank("q", ["a"])
        await reranker.aclose()
