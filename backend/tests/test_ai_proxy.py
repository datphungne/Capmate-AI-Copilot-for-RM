"""AI proxy routes (app/api/ai_proxy.py). No PostgreSQL needed: an app with only the AI router, an in-memory
SQLite session for `get_db`, and an `httpx.MockTransport` standing in for the AI service."""

import json

import httpx
import pytest
from app.api import ai_proxy
from app.core.database import Base, get_db
from app.models.entities import Record
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

ALL_ACTIVE = {"bank_statements": "ACTIVE", "e_invoices": "ACTIVE", "cic": "ACTIVE"}


class FakeAI:
    """Records forwarded requests and answers like the AI service (or fails like a dead one)."""

    def __init__(self) -> None:
        self.requests: list[httpx.Request] = []
        self.down = False

    def handler(self, request: httpx.Request) -> httpx.Response:
        if self.down:
            raise httpx.ConnectError("connection refused", request=request)
        self.requests.append(request)
        if request.url.path == "/v1/providers":
            return httpx.Response(200, json={"llm": {"provider": "mock"}}, headers={"x-trace-id": "trace-providers"})
        if request.url.path == "/v1/documents/extract":
            return httpx.Response(200, json={"document": {"status": "PENDING_CONFIRMATION"}}, headers={"x-trace-id": "trace-doc"})
        return httpx.Response(200, json={"echo": json.loads(request.content)}, headers={"x-trace-id": "trace-json"})

    @property
    def last(self) -> httpx.Request:
        return self.requests[-1]


@pytest.fixture
def fake_ai() -> FakeAI:
    return FakeAI()


@pytest.fixture
def session_factory():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    with factory.begin() as db:
        db.add(Record(kind="cases", id="SME0001", data={"caseId": "SME0001", "state": "PENDING_RM_REVIEW"}))
        db.add(Record(kind="consents", id="SME0001", data={"caseId": "SME0001", "scopes": {**ALL_ACTIVE, "cic": "REVOKED"}, "version": 2}))
        db.add(Record(kind="cases", id="SME0009", data={"caseId": "SME0009", "state": "RELEASED"}))
        db.add(Record(kind="consents", id="SME0009", data={"caseId": "SME0009", "scopes": ALL_ACTIVE, "version": 1}))
        db.add(Record(kind="cases", id="SME0007", data={"caseId": "SME0007", "state": "NOT_A_STATE"}))
    yield factory
    engine.dispose()


@pytest.fixture
def client(session_factory, fake_ai: FakeAI):
    app = FastAPI()
    app.include_router(ai_proxy.router)

    def db_override():
        with session_factory() as db:
            yield db

    async def ai_override():
        async with httpx.AsyncClient(base_url="http://ai.test", transport=httpx.MockTransport(fake_ai.handler)) as c:
            yield c

    app.dependency_overrides[get_db] = db_override
    app.dependency_overrides[ai_proxy.get_ai_client] = ai_override
    with TestClient(app) as test_client:
        yield test_client


def forwarded(fake_ai: FakeAI) -> dict:
    return json.loads(fake_ai.last.content)


def test_chat_overwrites_consent_and_state_from_db(client, fake_ai):
    body = {
        "case_id": "SME0001",
        "message": "Dòng tiền thiếu bao nhiêu?",
        "consent": ALL_ACTIVE,
        "case_state": "RELEASED",
        "context": {"case_id": "SME0001", "consent": ALL_ACTIVE, "case_state": "RELEASED", "forecast": {}},
    }
    resp = client.post("/api/ai/chat", json=body, headers={"X-Request-Id": "req-12345678"})
    assert resp.status_code == 200
    assert resp.headers["x-trace-id"] == "trace-json"
    sent = forwarded(fake_ai)
    assert fake_ai.last.url.path == "/v1/chat"
    assert fake_ai.last.headers["x-request-id"] == "req-12345678"
    assert sent["consent"] == {**ALL_ACTIVE, "cic": "REVOKED"}  # DB-enforced H1
    assert sent["case_state"] == "PENDING_RM_REVIEW"  # DB-enforced H3
    assert sent["context"]["consent"]["cic"] == "REVOKED" and sent["context"]["case_state"] == "PENDING_RM_REVIEW"
    assert sent["message"] == "Dòng tiền thiếu bao nhiêu?" and sent["context"]["forecast"] == {}


def test_missing_records_fail_closed(client, fake_ai):
    client.post("/api/ai/chat", json={"case_id": "SME1091", "message": "hi"})
    sent = forwarded(fake_ai)
    assert sent["consent"] == {"bank_statements": "NONE", "e_invoices": "NONE", "cic": "NONE"}
    assert sent["case_state"] == "DETECTED"
    client.post("/api/ai/chat", json={"case_id": "SME0007", "message": "hi"})
    assert forwarded(fake_ai)["case_state"] == "DETECTED"  # unknown state value in DB


def test_case_id_taken_from_inline_context(client, fake_ai):
    client.post("/api/ai/drafts", json={"context": {"case_id": "SME0009", "consent": {"cic": "NONE"}}})
    sent = forwarded(fake_ai)
    assert fake_ai.last.url.path == "/v1/drafts"
    assert sent["case_id"] == "SME0009" and sent["case_state"] == "RELEASED" and sent["context"]["consent"] == ALL_ACTIVE


@pytest.mark.parametrize(
    ("payload", "detail"),
    [
        ({"message": "hi"}, "case_id is required"),
        ({"case_id": "SME0001", "context": {"case_id": "SME0009"}, "message": "hi"}, "context.case_id does not match case_id"),
        ([1, 2], "Request body must be a JSON object"),
    ],
)
def test_case_scope_validation(client, fake_ai, payload, detail):
    resp = client.post("/api/ai/chat", json=payload)
    assert resp.status_code == 422 and resp.json()["detail"] == detail
    assert fake_ai.requests == []


def test_invalid_json(client, fake_ai):
    resp = client.post("/api/ai/chat", content=b"{not json", headers={"content-type": "application/json"})
    assert resp.status_code == 422 and fake_ai.requests == []


def test_revise_forwarded(client, fake_ai):
    body = {"case_id": "SME0009", "previous_draft": {"sections": [{"key": "summary", "text": "x"}]}, "feedback": "Bổ sung nguồn trả nợ"}
    assert client.post("/api/ai/drafts/revise", json=body).status_code == 200
    assert fake_ai.last.url.path == "/v1/drafts/revise" and forwarded(fake_ai)["feedback"] == "Bổ sung nguồn trả nợ"


def test_multipart_forwarded_unchanged(client, fake_ai):
    resp = client.post(
        "/api/ai/documents/extract",
        files={"file": ("DH-SME0001-01.pdf", b"%PDF-1.4 demo", "application/pdf")},
        data={"case_id": "SME0001"},
    )
    assert resp.status_code == 200 and resp.json() == {"document": {"status": "PENDING_CONFIRMATION"}}
    request = fake_ai.last
    assert request.url.path == "/v1/documents/extract"
    assert request.headers["content-type"].startswith("multipart/form-data; boundary=")
    assert b'filename="DH-SME0001-01.pdf"' in request.content and b"%PDF-1.4 demo" in request.content
    assert b'name="case_id"' in request.content


def test_upload_requires_multipart_and_size_limit(client, fake_ai, monkeypatch):
    assert client.post("/api/ai/documents/extract", json={"file": "x"}).status_code == 415
    monkeypatch.setattr(ai_proxy, "MAX_UPLOAD_BYTES", 100)
    resp = client.post("/api/ai/documents/extract", files={"file": ("a.pdf", b"%PDF-" + b"0" * 500, "application/pdf")})
    assert resp.status_code == 413 and fake_ai.requests == []


def test_knowledge_and_providers(client, fake_ai):
    assert client.post("/api/ai/knowledge/search", json={"query": "thông tư 39"}).json() == {"echo": {"query": "thông tư 39"}}
    resp = client.get("/api/ai/providers")
    assert resp.json() == {"llm": {"provider": "mock"}} and resp.headers["x-trace-id"] == "trace-providers"


def test_upstream_status_passed_through(client, fake_ai):
    fake_ai.handler = lambda request: httpx.Response(404, json={"detail": "Unknown case", "code": "case_not_found"})
    resp = client.post("/api/ai/chat", json={"case_id": "INT-0001", "message": "hi"})
    assert resp.status_code == 404 and resp.json()["code"] == "case_not_found"


def test_ai_down_returns_503(client, fake_ai):
    fake_ai.down = True
    for method, path, kwargs in [
        ("POST", "/api/ai/chat", {"json": {"case_id": "SME0001", "message": "hi"}}),
        ("GET", "/api/ai/providers", {}),
        ("POST", "/api/ai/documents/extract", {"files": {"file": ("a.pdf", b"%PDF-", "application/pdf")}}),
    ]:
        resp = client.request(method, path, **kwargs)
        assert resp.status_code == 503 and resp.json() == {"detail": "AI service unavailable"}


@pytest.mark.parametrize(
    ("method", "path"), [("GET", "/api/ai/audit"), ("POST", "/api/ai/guardrails/check"), ("POST", "/api/ai/embeddings"), ("GET", "/api/ai/chat")]
)
def test_unknown_ai_paths_not_routable(client, fake_ai, method, path):
    assert client.request(method, path).status_code in {404, 405}
    assert fake_ai.requests == []


def test_router_is_mounted_in_backend_app():
    from app.main import app

    paths = {route.path for route in app.routes}
    assert {
        "/api/ai/chat",
        "/api/ai/drafts",
        "/api/ai/drafts/revise",
        "/api/ai/documents/extract",
        "/api/ai/knowledge/search",
        "/api/ai/providers",
    } <= paths
    assert not any(p.startswith("/api/ai/{") for p in paths)
