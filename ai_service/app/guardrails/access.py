"""H1 consent gate and NFR-04 tenant isolation, ported from customerChat.ts."""

from __future__ import annotations

from app.context.models import CaseContext
from app.guardrails.jsregex import js

_SME_REF = js(r"\bSME\d{4}\b")
_TOKEN_REF = js(r"\bBIZ_[0-9A-F]{4}\b")


def consent_active(ctx: CaseContext) -> bool:
    """All three data-sharing scopes must be ACTIVE (fail closed)."""
    return ctx.consent.active()


def detect_cross_tenant(message: str, ctx: CaseContext) -> str | None:
    """First reference to another business id or token, upper-cased, or None."""
    own_id = ctx.case_id.upper()
    own_token = ctx.business_token.upper()
    for m in _SME_REF.findall(message):
        if m.upper() != own_id:
            return m.upper()
    for m in _TOKEN_REF.findall(message):
        if m.upper() != own_token:
            return m.upper()
    return None
