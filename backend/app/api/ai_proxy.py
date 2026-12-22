"""Explicit proxy routes to the CapMate AI service (docs/ai_service/DESIGN.md, section 3b items 1 and 6).

The backend is the source of truth for consent (H1) and case state (H3): before a case-scoped request is
forwarded, `consent` and `case_state` are loaded from the database and overwrite whatever the client sent,
both at the top level and inside an inline `context`. A missing consent record means every scope is NONE;
a missing case record means DETECTED (never released). Only the routes below are exposed; the AI service's
audit and guardrail-check endpoints are not proxied.
"""

import json
import os
from collections.abc import AsyncIterator
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.entities import Record
from app.services.logic import SCOPES

router = APIRouter(prefix="/api/ai", tags=["ai"])

AI_SERVICE_URL = os.getenv("AI_SERVICE_URL", "http://ai:8000")
# Above the AI service's own request budget (AI_REQUEST_BUDGET_S=40), so the service answers with a fallback first.
PROXY_TIMEOUT_S = float(os.getenv("AI_PROXY_TIMEOUT_S", "45"))
MAX_UPLOAD_BYTES = 10 * 1024 * 1024 + 64 * 1024  # 10 MB file plus multipart overhead
CONSENT_STATES = {"ACTIVE", "REVOKED", "NONE"}
CASE_STATES = {
    "DETECTED", "INVESTIGATING", "WAITING_FOR_CUSTOMER", "EVALUATING", "PENDING_RM_REVIEW",
    "APPROVED", "RELEASED", "RETURNED", "CLOSED", "REVOKED",
}  # fmt: skip
FAIL_CLOSED_STATE = "DETECTED"
TRACE_HEADERS = ("x-trace-id", "x-request-id")


async def get_ai_client() -> AsyncIterator[httpx.AsyncClient]:
    async with httpx.AsyncClient(base_url=AI_SERVICE_URL, timeout=PROXY_TIMEOUT_S) as client:
        yield client


DbSession = Annotated[Session, Depends(get_db)]
AIClient = Annotated[httpx.AsyncClient, Depends(get_ai_client)]


def db_consent(db: Session, case_id: str) -> dict[str, str]:
    record = db.get(Record, ("consents", case_id))
    scopes = (record.data or {}).get("scopes", {}) if record else {}
    return {scope: scopes.get(scope) if scopes.get(scope) in CONSENT_STATES else "NONE" for scope in SCOPES}


def db_case_state(db: Session, case_id: str) -> str:
    record = db.get(Record, ("cases", case_id))
    state = (record.data or {}).get("state") if record else None
    return state if state in CASE_STATES else FAIL_CLOSED_STATE


async def _json_body(request: Request) -> dict[str, Any]:
    try:
        body = await request.json()
    except (json.JSONDecodeError, UnicodeDecodeError):
        raise HTTPException(422, "Request body must be JSON") from None
    if not isinstance(body, dict):
        raise HTTPException(422, "Request body must be a JSON object")
    return body


def enforce_case_scope(body: dict[str, Any], db: Session) -> dict[str, Any]:
    """Overwrite consent and case state with the database values (the client can never raise its own)."""
    context = body.get("context")
    inline_id = context.get("case_id") if isinstance(context, dict) else None
    case_id = body.get("case_id") or inline_id
    if not isinstance(case_id, str) or not case_id:
        raise HTTPException(422, "case_id is required")
    if inline_id is not None and inline_id != case_id:
        raise HTTPException(422, "context.case_id does not match case_id")
    consent, state = db_consent(db, case_id), db_case_state(db, case_id)
    out = {**body, "case_id": case_id, "consent": consent, "case_state": state}
    if isinstance(context, dict):
        out["context"] = {**context, "consent": consent, "case_state": state}
    return out


def _forward_headers(request: Request, content_type: str | None = None) -> dict[str, str]:
    headers = {h: request.headers[h] for h in TRACE_HEADERS if h in request.headers}
    if content_type:
        headers["content-type"] = content_type
    return headers


async def _send(client: httpx.AsyncClient, method: str, path: str, **kwargs: Any) -> Response:
    try:
        upstream = await client.request(method, path, **kwargs)
    except httpx.TransportError:
        raise HTTPException(503, "AI service unavailable") from None
    headers = {"X-Trace-Id": upstream.headers["x-trace-id"]} if "x-trace-id" in upstream.headers else None
    return Response(upstream.content, upstream.status_code, headers=headers, media_type=upstream.headers.get("content-type", "application/json"))


async def _case_scoped(path: str, request: Request, db: Session, client: httpx.AsyncClient) -> Response:
    body = enforce_case_scope(await _json_body(request), db)
    return await _send(client, "POST", path, json=body, headers=_forward_headers(request))


@router.post("/chat")
async def ai_chat(request: Request, db: DbSession, client: AIClient):
    return await _case_scoped("/v1/chat", request, db, client)


@router.post("/drafts")
async def ai_draft(request: Request, db: DbSession, client: AIClient):
    return await _case_scoped("/v1/drafts", request, db, client)


@router.post("/drafts/revise")
async def ai_revise(request: Request, db: DbSession, client: AIClient):
    return await _case_scoped("/v1/drafts/revise", request, db, client)


@router.post("/documents/extract")
async def ai_extract(request: Request, client: AIClient):
    content_type = request.headers.get("content-type", "")
    if not content_type.startswith("multipart/form-data"):
        raise HTTPException(415, "multipart/form-data with a `file` field is required")
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "File exceeds 10 MB")
    body = await request.body()
    if len(body) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "File exceeds 10 MB")
    return await _send(client, "POST", "/v1/documents/extract", content=body, headers=_forward_headers(request, content_type))


@router.post("/knowledge/search")
async def ai_knowledge(request: Request, client: AIClient):
    return await _send(client, "POST", "/v1/knowledge/search", json=await _json_body(request), headers=_forward_headers(request))


@router.get("/providers")
async def ai_providers(request: Request, client: AIClient):
    return await _send(client, "GET", "/v1/providers", headers=_forward_headers(request))
