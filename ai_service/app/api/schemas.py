"""Request / response schemas of the public API (see docs/api_spec/API_SPEC.md, AI section)."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.context.models import CaseContext, CaseState, Consent


class _Req(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CaseScoped(_Req):
    """Inline `context` wins over the fixture of `case_id`; `consent` / `case_state` (set by the backend from its
    database) override both."""

    case_id: str | None = Field(default=None, pattern=r"^[A-Za-z0-9_-]{3,32}$")
    context: CaseContext | None = None
    consent: Consent | None = None
    case_state: CaseState | None = None

    @model_validator(mode="after")
    def _needs_case(self) -> CaseScoped:
        if self.case_id is None and self.context is None:
            raise ValueError("case_id or context is required")
        return self


class ChatRequest(CaseScoped):
    message: str = Field(min_length=1, max_length=2000)


class DraftRequest(CaseScoped):
    pass


class PreviousSection(_Req):
    key: str
    text: str = Field(max_length=8000)
    title: str | None = None
    fact_ids: list[str] = []


class PreviousDraft(BaseModel):
    model_config = ConfigDict(extra="ignore")
    draft_id: str | None = None
    revision: int = Field(default=1, ge=1, le=100)
    sections: list[PreviousSection] = Field(min_length=1, max_length=20)


class ReviseRequest(CaseScoped):
    previous_draft: PreviousDraft
    feedback: str = Field(min_length=1, max_length=4000)


class KnowledgeRequest(_Req):
    query: str = Field(min_length=1, max_length=1000)
    top_k: int = Field(default=4, ge=1, le=10)
    exclude_sources: list[str] = []


class GuardrailRequest(_Req):
    text: str = Field(min_length=1, max_length=20000)


class _Out(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Step(BaseModel):
    model_config = ConfigDict(extra="allow")
    name: str
    ms: float


class Meta(_Out):
    trace_id: str
    provider: str
    kind: str
    model: str | None = None
    degraded: bool
    fallback_reason: str | None = None
    latency_ms: float
    steps: list[Step]
    retried: bool = False
    usage: dict[str, int] | None = None


class SuggestedAction(_Out):
    label: str
    to: str


class Source(_Out):
    source: str
    heading: str
    score: float


class ChatReply(_Out):
    text: str
    intent: str
    fact_ids: list[str]
    guardrails: list[str]
    blocked_wording_stripped: bool
    suggested_action: SuggestedAction | None
    quick_replies: list[str]
    sources: list[Source]
    simulated: bool


class ChatResponse(_Out):
    reply: ChatReply
    meta: Meta


class DraftSection(_Out):
    key: str
    title: str
    text: str
    fact_ids: list[str]


class Draft(_Out):
    draft_id: str
    case_id: str
    status: str
    revision: int
    decision: str
    sections: list[DraftSection]
    text: str
    fact_ids: list[str]
    guardrails: list[str]
    blocked_wording_stripped: bool


class FeedbackReport(_Out):
    flagged: bool
    flags: list[str]
    addressed_sections: list[str]
    masked: str


class DraftResponse(_Out):
    draft: Draft
    meta: Meta
    feedback: FeedbackReport | None = None


class DocumentField(_Out):
    key: str
    label: str
    value: int | str
    display: str
    raw: str
    confidence: float
    source: str
    fact_id: str | None
    status: str


class Document(_Out):
    document_id: str
    filename: str
    mime: str
    size_bytes: int
    sha256: str
    status: str
    container: str
    content: dict[str, Any]
    fields: list[DocumentField]
    missing_fields: list[str]
    injection: dict[str, Any]
    pii: dict[str, int]
    reconciliation: dict[str, Any] | None
    ocr: dict[str, Any]


class DocumentResponse(_Out):
    document: Document
    meta: Meta


class KnowledgeHit(_Out):
    chunk_id: str
    source: str
    heading: str
    text: str
    score: float


class KnowledgeResponse(_Out):
    results: list[KnowledgeHit]
    meta: Meta


class GuardrailResponse(_Out):
    blocked_phrases: list[str]
    sanitized_text: str
    pii: dict[str, int]
    masked_text: str
    injection: bool
    injection_flags: list[str]
