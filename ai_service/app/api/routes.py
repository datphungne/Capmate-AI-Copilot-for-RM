"""HTTP routes of the AI service."""

from __future__ import annotations

import asyncio
from typing import Annotated, Any

from fastapi import APIRouter, File, Form, Query, Request, UploadFile

from app.api.schemas import (
    ChatRequest,
    ChatResponse,
    DocumentResponse,
    DraftRequest,
    DraftResponse,
    GuardrailRequest,
    GuardrailResponse,
    KnowledgeRequest,
    KnowledgeResponse,
    ReviseRequest,
)
from app.context.models import CaseContext
from app.errors import AIError
from app.guardrails.injection import scan_untrusted
from app.guardrails.pii import mask_pii, pii_findings
from app.guardrails.wording import find_blocked_phrases, sanitize_wording
from app.observability.tracing import Trace
from app.providers.resilience import request_budget
from app.services import Services

router = APIRouter()


def _services(request: Request) -> Services:
    return request.app.state.services


def _trace(request: Request) -> Trace:
    return request.state.trace


def _context(svc: Services, body: Any) -> CaseContext:
    return svc.contexts.resolve(body.case_id, body.context, body.consent, body.case_state)


@router.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/v1/providers")
async def providers(request: Request) -> dict[str, Any]:
    svc = _services(request)
    out: dict[str, Any] = {}
    wrappers = svc.providers.all()
    healths = await asyncio.gather(*(w.primary.health() for w in wrappers.values() if w is not None))
    it = iter(healths)
    for capability, wrapper in wrappers.items():
        if wrapper is None:
            out[capability] = {"provider": "none", "kind": "disabled", "model": None, "reachable": False, "detail": "disabled", "fallback": None}
            continue
        h = next(it)
        primary = wrapper.primary
        entry = {
            "provider": primary.name,
            "kind": primary.kind,
            "model": primary.model,
            "reachable": h.reachable,
            "detail": h.detail,
            "fallback": wrapper.fallback.name if wrapper.fallback is not None and svc.settings.ai_fallback_to_mock else None,
        }
        if capability == "embeddings":
            entry["dim"] = getattr(primary, "dim", None)
        out[capability] = entry
    s = svc.settings
    out["policy"] = {
        "timeout_s": s.ai_timeout_s,
        "retries": s.ai_retries,
        "fallback_to_mock": s.ai_fallback_to_mock,
        "request_budget_s": s.ai_request_budget_s,
    }
    out["knowledge"] = {"chunks": len(svc.knowledge.chunks), "sources": svc.knowledge.sources}
    out["cases"] = svc.contexts.case_ids()
    return out


@router.post("/v1/chat", response_model=ChatResponse)
async def chat(body: ChatRequest, request: Request) -> dict[str, Any]:
    svc = _services(request)
    ctx = _context(svc, body)
    with request_budget(svc.settings.ai_request_budget_s):
        return await svc.chat.respond(body.message, ctx, _trace(request))


@router.post("/v1/drafts", response_model=DraftResponse)
async def draft(body: DraftRequest, request: Request) -> dict[str, Any]:
    svc = _services(request)
    ctx = _context(svc, body)
    with request_budget(svc.settings.ai_request_budget_s):
        return await svc.drafts.draft(ctx, _trace(request))


@router.post("/v1/drafts/revise", response_model=DraftResponse)
async def revise(body: ReviseRequest, request: Request) -> dict[str, Any]:
    svc = _services(request)
    ctx = _context(svc, body)
    with request_budget(svc.settings.ai_request_budget_s):
        return await svc.drafts.revise(ctx, body.previous_draft.model_dump(), body.feedback, _trace(request))


@router.post("/v1/documents/extract", response_model=DocumentResponse)
async def extract_document(
    request: Request,
    file: Annotated[UploadFile, File()],
    case_id: Annotated[str | None, Form(pattern=r"^[A-Za-z0-9_-]{3,32}$")] = None,
) -> dict[str, Any]:
    svc = _services(request)
    limit = int(svc.settings.ai_max_upload_mb * 1024 * 1024)
    data = await file.read(limit + 1)
    ctx = None
    if case_id:
        try:
            ctx = svc.contexts.load(case_id)
        except AIError as exc:
            if exc.status != 404:
                raise
    with request_budget(svc.settings.ai_request_budget_s):
        return await svc.documents.extract(data, file.filename or "upload", file.content_type or "", ctx, _trace(request))


@router.post("/v1/knowledge/search", response_model=KnowledgeResponse)
async def knowledge_search(body: KnowledgeRequest, request: Request) -> dict[str, Any]:
    svc = _services(request)
    trace = _trace(request)
    with request_budget(svc.settings.ai_request_budget_s), trace.step("knowledge_search") as step:
        found = await svc.knowledge.search(body.query, body.top_k, frozenset(body.exclude_sources))
        step.update(hits=len(found.hits), embedder=found.embedder, reranker=found.reranker)
    return {
        "results": [
            {"chunk_id": h.chunk.id, "source": h.chunk.source, "heading": h.chunk.heading, "text": h.chunk.text, "score": round(h.score, 4)}
            for h in found.hits
        ],
        "meta": {
            "trace_id": trace.trace_id,
            "provider": found.embedder,
            "kind": "mock" if found.embedder == "mock" else "real",
            "model": None,
            "degraded": found.degraded,
            "fallback_reason": "; ".join(found.fallback_reasons) or None,
            "latency_ms": trace.elapsed_ms(),
            "steps": trace.steps,
        },
    }


@router.post("/v1/guardrails/check", response_model=GuardrailResponse)
async def guardrails_check(body: GuardrailRequest) -> dict[str, Any]:
    flags = scan_untrusted(body.text)
    return {
        "blocked_phrases": find_blocked_phrases(body.text),
        "sanitized_text": sanitize_wording(body.text),
        "pii": pii_findings(body.text),
        "masked_text": mask_pii(body.text),
        "injection": bool(flags),
        "injection_flags": flags,
    }


@router.get("/v1/audit")
async def audit(request: Request, limit: Annotated[int, Query(ge=1, le=500)] = 50) -> dict[str, Any]:
    return {"events": _services(request).audit.recent(limit)}
