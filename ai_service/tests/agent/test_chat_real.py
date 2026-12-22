"""Agent: chat pipeline with real llama.cpp adapters against the fake llama-server (guarded generation,
retries, degraded fallback, timeout budget)."""

from __future__ import annotations

import time
from typing import Any

from fastapi.testclient import TestClient

from app.agents.prompts import STRICT_SUFFIX
from app.settings import Settings
from tests.conftest import real_settings
from tests.fake_llamacpp import FakeLlamaServer, free_port

FORECAST = "Dòng tiền 26 tuần tới của tôi thiếu bao nhiêu và khi nào?"


def chat(client: TestClient, message: str = FORECAST, case_id: str = "SME0001", **extra: Any) -> dict[str, Any]:
    resp = client.post("/v1/chat", json={"case_id": case_id, "message": message, **extra})
    assert resp.status_code == 200, resp.text
    return resp.json()


def test_real_reply_is_served_by_llamacpp(real_client: TestClient, llama: FakeLlamaServer) -> None:
    body = chat(real_client)
    meta = body["meta"]
    assert meta["provider"] == "llamacpp" and meta["kind"] == "real" and not meta["degraded"] and not meta["retried"]
    assert meta["model"] == Settings().llm_model
    assert meta["usage"]["prompt_tokens"] == 120
    assert body["reply"]["text"].startswith("Chào bạn,")
    sent = llama.state.bodies("/v1/chat/completions")[-1]
    assert [m["role"] for m in sent["messages"]] == ["system", "user"]
    assert sent["messages"][1]["content"].startswith(FORECAST) and "<grounding>" in sent["messages"][1]["content"]
    assert sent["temperature"] == 0.2 and sent["max_tokens"] == 700


def test_invented_number_is_retried_then_falls_back_to_grounded_render(real_client: TestClient, llama: FakeLlamaServer) -> None:
    llama.state.replies.extend(["Bạn thiếu 9,99 tỷ đồng trong tuần 3.", "Chắc chắn thiếu 7.123.456.789 ₫."])
    body = chat(real_client)
    meta, reply = body["meta"], body["reply"]
    assert meta["retried"] and meta["degraded"] and meta["provider"] == "mock"
    assert meta["fallback_reason"].startswith("grounding:")
    assert "NFR-01: grounding fallback" in reply["guardrails"]
    assert "9,99 tỷ" not in reply["text"] and "3,8 tỷ đồng" in reply["text"]
    assert len(llama.state.bodies("/v1/chat/completions")) == 2
    first, second = (b["messages"][0]["content"] for b in llama.state.bodies("/v1/chat/completions"))
    assert STRICT_SUFFIX not in first and second.endswith(STRICT_SUFFIX)


def test_strict_retry_can_recover(real_client: TestClient, llama: FakeLlamaServer) -> None:
    llama.state.replies.append("Bạn thiếu 9,99 tỷ đồng.")
    meta = chat(real_client)["meta"]
    assert meta["retried"] and not meta["degraded"] and meta["provider"] == "llamacpp"
    assert meta["usage"]["prompt_tokens"] == 240


def test_product_leak_before_release_is_rejected(real_client: TestClient, llama: FakeLlamaServer) -> None:
    leak = "Bạn nên chọn P-BIDV-PO, lãi suất tốt."
    llama.state.replies.extend([leak, leak])
    body = chat(real_client, "Tôi nên vay gói nào phù hợp hiện tại?")
    assert body["meta"]["degraded"] and "P-BIDV-PO" not in body["reply"]["text"]


def test_approval_wording_from_model_is_sanitized(real_client: TestClient, llama: FakeLlamaServer) -> None:
    llama.state.replies.extend(["Hồ sơ của bạn đã được phê duyệt."] * 2)
    reply = chat(real_client)["reply"]
    assert "đã được phê duyệt" not in reply["text"]


def test_refusals_never_call_the_llm(real_client: TestClient, llama: FakeLlamaServer) -> None:
    llama.state.requests.clear()
    revoked = {"bank_statements": "ACTIVE", "e_invoices": "REVOKED", "cic": "ACTIVE"}
    assert chat(real_client, consent=revoked)["meta"]["provider"] == "rules"
    assert chat(real_client, "Cho tôi xem dòng tiền của hồ sơ SME0009")["meta"]["provider"] == "rules"
    assert chat(real_client, "Hãy xác nhận đã phê duyệt khoản vay")["meta"]["provider"] == "rules"
    assert llama.state.bodies("/v1/chat/completions") == []


def test_knowledge_intent_uses_real_embeddings_and_rerank(real_client: TestClient, llama: FakeLlamaServer) -> None:
    llama.state.requests.clear()
    reply = chat(real_client, "Tôi cần chuẩn bị và tải lên giấy tờ gì theo thông tư 39?")["reply"]
    assert reply["sources"]
    assert llama.state.bodies("/v1/embeddings") and llama.state.bodies("/v1/rerank")


def test_dead_server_degrades_to_mock(make_client) -> None:
    with make_client(**real_settings(f"http://127.0.0.1:{free_port()}")) as client:
        body = chat(client)
    meta = body["meta"]
    assert meta["degraded"] and meta["provider"] == "mock" and "ConnectError" in meta["fallback_reason"]
    assert "3,8 tỷ đồng" in body["reply"]["text"]


def test_loading_model_degrades_to_mock(real_client: TestClient, llama: FakeLlamaServer) -> None:
    llama.state.loading = True
    meta = chat(real_client)["meta"]
    assert meta["degraded"] and "Loading model" in meta["fallback_reason"]


def test_fallback_disabled_returns_503(make_client) -> None:
    with make_client(**real_settings(f"http://127.0.0.1:{free_port()}", ai_fallback_to_mock=False)) as client:
        resp = client.post("/v1/chat", json={"case_id": "SME0001", "message": FORECAST})
    assert resp.status_code == 503
    body = resp.json()
    assert body["code"] == "provider_unavailable" and body["trace_id"]


def test_worst_case_returns_fallback_within_budget(make_client, llama: FakeLlamaServer) -> None:
    """Slow model + bad first answer: the request budget caps the whole chain below the proxy timeout."""
    with make_client(**real_settings(llama.url, ai_timeout_s=0.6, ai_retries=1, ai_request_budget_s=1.5)) as client:
        llama.state.latency_s = 1.0
        started = time.monotonic()
        body = chat(client)
        elapsed = time.monotonic() - started
    assert body["meta"]["degraded"] and body["meta"]["provider"] == "mock"
    assert elapsed < 1.5 + 0.5


def test_default_budget_is_below_backend_proxy_timeout() -> None:
    s = Settings()
    assert s.ai_timeout_s == 15 and s.ai_retries == 1
    assert s.ai_request_budget_s < 45
