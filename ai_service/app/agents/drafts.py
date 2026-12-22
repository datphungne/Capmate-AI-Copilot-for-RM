"""Draft agent (POST /v1/drafts, POST /v1/drafts/revise), design 2.4 + 3b item 5.

The RM-facing advisory draft has 9 sections, always `DRAFT_PENDING_RM_REVIEW`. P08 cases get zero credit
options and at least 3 non-credit levers. Revise is stateless: {context, previous_draft, feedback}; RM feedback
is PII-masked and injection-scanned, and flagged feedback is never forwarded to the model.
"""

from __future__ import annotations

import hashlib
import json
from typing import Any

from app.agents.draft_templates import SECTION_KEYS, SECTION_TITLES
from app.agents.generation import Evaluation, generate
from app.context.models import CaseContext
from app.guardrails.grounding import collect_allowed_values
from app.guardrails.injection import scan_untrusted
from app.guardrails.jsregex import js
from app.guardrails.output import OutputCheck, check_output
from app.guardrails.pii import mask_pii
from app.guardrails.wording import ADVISORY_NOTICE_TEXT, sanitize_wording
from app.observability.audit import AuditLog
from app.observability.tracing import Trace
from app.providers.base import LLMProvider
from app.providers.resilience import Resilient
from app.settings import Settings
from app.tools import case_tools as tools

STATUS = "DRAFT_PENDING_RM_REVIEW"
DRAFT_SCHEMA: dict[str, Any] = {
    "type": "json_schema",
    "json_schema": {
        "name": "advisory_draft",
        "schema": {
            "type": "object",
            "properties": {
                "sections": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {"key": {"type": "string", "enum": list(SECTION_KEYS)}, "text": {"type": "string"}},
                        "required": ["key", "text"],
                    },
                }
            },
            "required": ["sections"],
        },
    },
}
FEEDBACK_SECTIONS: tuple[tuple[str, str], ...] = (
    ("summary", r"tóm tắt|tổng quan"),
    ("cash_need", r"nhu cầu|dòng tiền|thiếu hụt|số dư"),
    ("cause", r"nguyên nhân|lý do"),
    ("options_compared", r"so sánh|phương án|sản phẩm|xếp hạng"),
    ("recommendation", r"khuyến nghị|đề xuất|kết luận"),
    ("repayment_source", r"trả nợ|nguồn thu|thu tiền"),
    ("non_credit_levers", r"phi tín dụng|đòn bẩy|chi phí|giãn hạn"),
    ("documents", r"giấy tờ|hồ sơ|chứng từ|thông tư"),
    ("caveats", r"rủi ro|lưu ý|điều kiện|giới hạn"),
)
_FEEDBACK_RES = tuple((key, js(src)) for key, src in FEEDBACK_SECTIONS)
_MIN_LEVERS = 3


def addressed_sections(feedback: str) -> list[str]:
    return [key for key, pattern in _FEEDBACK_RES if pattern.search(feedback)]


class DraftAgent:
    def __init__(self, llm: Resilient[LLMProvider], audit: AuditLog, settings: Settings) -> None:
        self.llm = llm
        self.audit = audit
        self.settings = settings

    def _grounding(
        self, ctx: CaseContext, revision: int, detailed: list[str], feedback: str | None, previous: list[dict[str, str]] | None
    ) -> dict[str, Any]:
        payload = {
            "cash_forecast": tools.cash_forecast(ctx),
            "cash_drivers": tools.cash_drivers(ctx),
            "rm_options": tools.rm_options(ctx),
            "non_credit_levers": tools.non_credit_levers(ctx),
            "documents_checklist": tools.documents_checklist(ctx),
            "repayment_sources": tools.repayment_sources(ctx),
        }
        header = {**tools.case_header(ctx), "segment": ctx.segment, "decision": ctx.decision}
        return {
            "task": "draft",
            "case": header,
            "tools": payload,
            "allowed_fact_ids": sorted(ctx.facts),
            "sections_required": list(SECTION_KEYS),
            "detailed_sections": detailed,
            "revision": revision,
            "rm_feedback": feedback,
            "previous_draft": previous,
        }

    def _visible_products(self, ctx: CaseContext) -> set[str]:
        if ctx.p08.triggered:
            return set()
        return {o.product_id for o in ctx.options if tools.product_allowed(ctx, o)}

    def _evaluate(self, raw: str, ctx: CaseContext, payload: dict[str, Any]) -> Evaluation[list[tuple[str, OutputCheck]]]:
        try:
            data = json.loads(raw)
            sections = {s["key"]: str(s["text"]) for s in data["sections"] if s.get("key") in SECTION_KEYS}
        except (json.JSONDecodeError, KeyError, TypeError, AttributeError):
            return Evaluation(False, [], ["draft is not valid JSON with sections[{key, text}]"])
        problems = [f"missing section '{k}'" for k in SECTION_KEYS if not sections.get(k, "").strip()]
        if problems:
            return Evaluation(False, [], problems)
        allowed = collect_allowed_values(payload) | {float(f.value) for f in ctx.facts.values() if isinstance(f.value, int | float)}
        visible = self._visible_products(ctx)
        checks = [
            (k, check_output(sections[k], allowed_values=allowed, valid_fact_ids=ctx.facts.keys(), visible_products=visible)) for k in SECTION_KEYS
        ]
        for key, check in checks:
            problems += [f"{key}: {p}" for p in check.problems()]
        levers = dict(checks)["non_credit_levers"].text
        if ctx.p08.triggered and sum(1 for line in levers.splitlines() if line.strip()[:2].rstrip(".").isdigit()) < _MIN_LEVERS:
            problems.append("P08 draft needs at least 3 non-credit levers")
        return Evaluation(not problems, checks, problems)

    async def draft(
        self,
        ctx: CaseContext,
        trace: Trace,
        *,
        revision: int = 1,
        detailed: list[str] | None = None,
        feedback: str | None = None,
        previous: list[dict[str, str]] | None = None,
    ) -> dict[str, Any]:
        with trace.step("tools") as step:
            g = self._grounding(ctx, revision, detailed or [], feedback, previous)
            step.update(tools=sorted(g["tools"]))
        gen = await generate(
            self.llm,
            g,
            lambda raw: self._evaluate(raw, ctx, g["tools"]),
            trace,
            temperature=self.settings.ai_llm_temperature,
            max_tokens=max(self.settings.ai_llm_max_tokens, 1500),
            response_format=DRAFT_SCHEMA,
        )
        sections = []
        stripped = False
        for key, check in gen.result:
            stripped = stripped or check.stripped
            sections.append({"key": key, "title": SECTION_TITLES[key], "text": check.text, "fact_ids": ctx.valid_fact_ids(list(check.cited))})
        body = "\n\n".join(f"{s['title']}\n{s['text']}" for s in sections)
        text = body if ADVISORY_NOTICE_TEXT in body else f"{body}\n\n{ADVISORY_NOTICE_TEXT}."
        guardrails = ["H3: Chờ RM duyệt", "H4: Chỉ tư vấn", "NFR-01: Truy vết FactStore"]
        if ctx.p08.triggered:
            guardrails.append("P08: DO_NOT_BORROW")
        if gen.grounding_fallback:
            guardrails.append("NFR-01: grounding fallback")
        fact_ids = ctx.valid_fact_ids([f for s in sections for f in s["fact_ids"]])
        draft_id = f"DRAFT-{ctx.case_id}-r{revision}-{hashlib.sha256(text.encode()).hexdigest()[:8]}"
        draft = {
            "draft_id": draft_id,
            "case_id": ctx.case_id,
            "status": STATUS,
            "revision": revision,
            "decision": "DO_NOT_BORROW" if ctx.p08.triggered else ctx.decision,
            "sections": sections,
            "text": text,
            "fact_ids": fact_ids,
            "guardrails": guardrails,
            "blocked_wording_stripped": stripped,
        }
        meta = gen.meta(trace)
        self.audit.record(
            "draft", trace.trace_id, case_id=ctx.case_id, revision=revision, provider=meta["provider"], degraded=meta["degraded"], fact_ids=fact_ids
        )
        return {"draft": draft, "meta": meta}

    async def revise(self, ctx: CaseContext, previous: dict[str, Any], feedback: str, trace: Trace) -> dict[str, Any]:
        with trace.step("feedback_guard") as step:
            masked = mask_pii(feedback)
            flags = scan_untrusted(feedback)
            step.update(flags=flags)
        targets = [] if flags else addressed_sections(masked)
        prev_sections = [{"key": s["key"], "text": sanitize_wording(mask_pii(s["text"]))} for s in previous.get("sections", [])]
        out = await self.draft(
            ctx,
            trace,
            revision=int(previous.get("revision", 1)) + 1,
            detailed=targets,
            feedback=None if flags else sanitize_wording(masked),
            previous=prev_sections,
        )
        if flags:
            out["draft"]["guardrails"].append("H4: Phản hồi RM chứa chỉ dẫn bị chặn")
        out["feedback"] = {"flagged": bool(flags), "flags": flags, "addressed_sections": targets, "masked": masked}
        return out
