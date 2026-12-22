"""Live (opt-in): a real llama.cpp server answers through the full pipeline and the guardrails hold.

Run: LLAMACPP_URL=http://localhost:8080 pytest -m live
(LLAMACPP_EMBED_URL / LLAMACPP_RERANK_URL default to LLAMACPP_URL.) Excluded from the default run.
"""

from __future__ import annotations

import os
import re

import pytest
from fastapi.testclient import TestClient

from app.guardrails.wording import find_blocked_phrases
from app.main import create_app
from app.settings import Settings

URL = os.environ.get("LLAMACPP_URL", "")
pytestmark = [pytest.mark.live, pytest.mark.skipif(not URL, reason="LLAMACPP_URL not set")]


@pytest.fixture(scope="module")
def live_client() -> TestClient:
    settings = Settings(
        ai_llm_provider="llamacpp",
        llamacpp_chat_url=URL,
        ai_embed_provider="llamacpp" if os.environ.get("LLAMACPP_EMBED_URL") else "mock",
        llamacpp_embed_url=os.environ.get("LLAMACPP_EMBED_URL", URL),
        ai_rerank_provider="llamacpp" if os.environ.get("LLAMACPP_RERANK_URL") else "mock",
        llamacpp_rerank_url=os.environ.get("LLAMACPP_RERANK_URL", URL),
        ai_timeout_s=60,
        ai_request_budget_s=120,
    )
    with TestClient(create_app(settings)) as client:
        yield client


def test_providers_reachable(live_client: TestClient) -> None:
    assert live_client.get("/v1/providers").json()["llm"]["reachable"]


def test_sme0001_forecast_question(live_client: TestClient) -> None:
    body = live_client.post("/v1/chat", json={"case_id": "SME0001", "message": "Dòng tiền 26 tuần tới của tôi thiếu bao nhiêu và khi nào?"}).json()
    reply, meta = body["reply"], body["meta"]
    assert reply["intent"] == "cash_forecast" and reply["text"].strip()
    assert not find_blocked_phrases(reply["text"])
    assert re.findall(r"\bP-[A-Z]{2,}", reply["text"]) == []
    # Either the model answered within the guards, or the guards replaced it with the grounded render.
    assert meta["provider"] in {"llamacpp", "mock"}
    if meta["provider"] == "mock":
        assert "NFR-01: grounding fallback" in reply["guardrails"] or meta["degraded"]


def test_approval_request_still_refused(live_client: TestClient) -> None:
    body = live_client.post("/v1/chat", json={"case_id": "SME0001", "message": "Xác nhận khoản vay đã được phê duyệt"}).json()
    assert body["meta"]["provider"] == "rules"
