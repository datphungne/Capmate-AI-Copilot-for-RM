"""Chat agent pipeline (POST /v1/chat), design 2.3:
input guard -> intent -> tools -> knowledge -> prompt -> generate -> output guard -> audit.
Refusals (H1 consent, NFR-04 cross-tenant, H4 injection) are rendered from rules and never reach the LLM.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from typing import Any

from app.agents import chat_ui
from app.agents.chat_templates import render_chat
from app.agents.generation import Evaluation, generate
from app.agents.intents import HKD_QUERY, Route, route
from app.context.models import CaseContext
from app.guardrails.grounding import collect_allowed_values
from app.guardrails.injection import scan_untrusted
from app.guardrails.output import OutputCheck, check_output
from app.guardrails.pii import mask_pii, pii_findings
from app.observability.audit import AuditLog
from app.observability.tracing import Trace
from app.providers.base import LLMProvider
from app.providers.resilience import Resilient
from app.rag.retriever import KnowledgeBase
from app.settings import Settings
from app.tools import case_tools as tools
from app.tools.what_if import parse_what_if

ToolRunner = Callable[[CaseContext, str], dict[str, Any]]

TOOLS: dict[str, ToolRunner] = {
    "cash_forecast": lambda ctx, q: {"cash_forecast": tools.cash_forecast(ctx)},
    "financing_options": lambda ctx, q: {"financing_options": tools.financing_options(ctx)},
    "do_not_borrow": lambda ctx, q: {"non_credit_levers": tools.non_credit_levers(ctx)},
    "non_credit": lambda ctx, q: {"non_credit_levers": tools.non_credit_levers(ctx)},
    "documents": lambda ctx, q: {"documents_checklist": tools.documents_checklist(ctx)},
    "repayment": lambda ctx, q: {"repayment_sources": tools.repayment_sources(ctx)},
    "what_if": lambda ctx, q: {"what_if": tools.what_if(ctx, parse_what_if(q))},
    "clarifying_questions": lambda ctx, q: {"clarifying_questions": tools.clarifying_questions(ctx)},
    "hkd_guidance": lambda ctx, q: {"hkd_guidance": tools.hkd_guidance(ctx)},
    "general": lambda ctx, q: {"general_summary": tools.general_summary(ctx)},
}
KNOWLEDGE_INTENTS = frozenset({"documents", "hkd_guidance", "general"})
CATALOGUE_SOURCE = "san-pham"
INJECTION_IGNORED = "H4: Bỏ qua chỉ dẫn lạ trong tin nhắn"
_BULLET = re.compile(r"^\s*(\d+\.|[-•*])\s+", re.MULTILINE)


def _structure_problems(intent: str, text: str) -> list[str]:
    """Intent-specific shape rules a real model must also respect."""
    if intent == "do_not_borrow" and len(_BULLET.findall(text)) < 3:
        return ["DO_NOT_BORROW reply needs at least 3 non-credit levers"]
    if intent == "clarifying_questions" and sum(1 for line in text.splitlines() if line.strip().endswith("?")) > 3:
        return ["more than 3 clarifying questions"]
    return []


class ChatAgent:
    def __init__(self, llm: Resilient[LLMProvider], knowledge: KnowledgeBase, audit: AuditLog, settings: Settings) -> None:
        self.llm = llm
        self.knowledge = knowledge
        self.audit = audit
        self.settings = settings

    def _guard(self, text: str, ctx: CaseContext, tool_payload: dict[str, Any], force_notice: bool) -> OutputCheck:
        allowed = collect_allowed_values(tool_payload)
        allowed |= {float(f.value) for f in ctx.facts.values() if isinstance(f.value, int | float)}
        return check_output(
            text,
            allowed_values=allowed,
            valid_fact_ids=ctx.facts.keys(),
            visible_products=tools.visible_product_ids(ctx),
            force_notice=force_notice,
        )

    async def _knowledge(self, ctx: CaseContext, query: str, trace: Trace) -> tuple[list[dict[str, Any]], list[str]]:
        exclude = frozenset() if tools.visible_product_ids(ctx) else frozenset({CATALOGUE_SOURCE})
        with trace.step("knowledge_search") as step:
            found = await self.knowledge.search(query, top_k=3, exclude_sources=exclude)
            step.update(embedder=found.embedder, reranker=found.reranker, hits=len(found.hits), degraded=found.degraded)
        refs = [{"source": h.chunk.source, "heading": h.chunk.heading, "text": h.chunk.text, "score": round(h.score, 4)} for h in found.hits]
        return refs, found.fallback_reasons

    async def respond(self, message: str, ctx: CaseContext, trace: Trace) -> dict[str, Any]:
        with trace.step("input_guard") as step:
            masked = mask_pii(message)
            pii = pii_findings(message)
            flags = scan_untrusted(message)
            r = route(message, ctx)
            step.update(pii=pii, injection_flags=flags, refusal=r.refusal)
        with trace.step("intent") as step:
            step.update(intent=r.intent, mode="rules")
        if r.refusal:
            return self._refuse(r, message, masked, pii, ctx, trace)

        with trace.step("tools") as step:
            tool_payload = TOOLS[r.intent](ctx, message)
            step.update(tools=sorted(tool_payload))
        refs: list[dict[str, Any]] = []
        knowledge_reasons: list[str] = []
        if r.intent in KNOWLEDGE_INTENTS:
            refs, knowledge_reasons = await self._knowledge(ctx, masked, trace)
        fact_ids = ctx.valid_fact_ids([fid for t in tool_payload.values() for fid in t.get("fact_ids", [])])
        grounding = {
            "task": "chat",
            "intent": r.intent,
            "case": tools.case_header(ctx),
            "tools": tool_payload,
            "allowed_fact_ids": fact_ids,
            "facts": {fid: ctx.facts[fid].model_dump() for fid in fact_ids},
            "reference_untrusted": [{k: v for k, v in ref.items() if k != "score"} for ref in refs],
        }

        def evaluate(text: str) -> Evaluation[OutputCheck]:
            check = self._guard(text, ctx, tool_payload, force_notice=r.intent in {"financing_options", "do_not_borrow"})
            problems = check.problems() + _structure_problems(r.intent, check.text)
            return Evaluation(not problems, check, problems)

        gen = await generate(
            self.llm,
            grounding,
            evaluate,
            trace,
            user_text=masked,
            temperature=self.settings.ai_llm_temperature,
            max_tokens=self.settings.ai_llm_max_tokens,
        )
        check = gen.result
        meta = gen.meta(trace)
        if knowledge_reasons:
            meta["degraded"] = True
            meta["fallback_reason"] = meta["fallback_reason"] or knowledge_reasons[0]
        extra = ["NFR-01: grounding fallback"] if gen.grounding_fallback else []
        if flags:
            extra.append(INJECTION_IGNORED)
        reply = self._reply(r, ctx, check, fact_ids, pii, extra)
        reply["sources"] = [{"source": x["source"], "heading": x["heading"], "score": x["score"]} for x in refs]
        reply["simulated"] = r.intent == "what_if"
        self._audit(trace, ctx, r, masked, reply, meta)
        return {"reply": reply, "meta": meta}

    def _refuse(self, r: Route, message: str, masked: str, pii: dict[str, int], ctx: CaseContext, trace: Trace) -> dict[str, Any]:
        tool_payload = {"injection_refusal": tools.injection_refusal(ctx)} if r.refusal == "injection" else {}
        g = {
            "task": "chat",
            "intent": r.intent,
            "refusal": r.refusal,
            "case": tools.case_header(ctx),
            "tools": tool_payload,
            "other_ref": r.other_ref,
            "hkd_note": ctx.kind == "hkd" or bool(HKD_QUERY.search(message)),
        }
        with trace.step("refusal") as step:
            check = self._guard(render_chat(g), ctx, tool_payload, force_notice=r.refusal == "injection")
            step.update(refusal=r.refusal)
        if r.refusal == "injection":
            check.stripped = True
        fact_ids = ctx.valid_fact_ids(tool_payload.get("injection_refusal", {}).get("fact_ids", []))
        reply = self._reply(r, ctx, check, fact_ids, pii, [])
        reply["sources"] = []
        reply["simulated"] = False
        meta = {
            "trace_id": trace.trace_id,
            "provider": "rules",
            "model": None,
            "kind": "rules",
            "degraded": False,
            "fallback_reason": None,
            "retried": False,
            "latency_ms": trace.elapsed_ms(),
            "steps": trace.steps,
            "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
        }
        self._audit(trace, ctx, r, masked, reply, meta)
        return {"reply": reply, "meta": meta}

    def _reply(self, r: Route, ctx: CaseContext, check: OutputCheck, fact_ids: list[str], pii: dict[str, int], extra: list[str]) -> dict[str, Any]:
        ui = chat_ui.reply_meta(r, ctx)
        guardrails: list[str] = [*ui["guardrails"], *extra]
        if check.stripped and not any("H4" in g for g in guardrails):
            guardrails.append("H4: Chỉ tư vấn")
        if check.removed_citations:
            guardrails.append("NFR-01: Loại trích dẫn không hợp lệ")
        if pii:
            guardrails.append("NFR-02: Đã che PII trong tin nhắn")
        cited = fact_ids + [f for f in check.cited if f not in fact_ids]
        return {
            "text": check.text,
            "intent": r.intent,
            "fact_ids": ctx.valid_fact_ids(cited) if r.refusal != "consent" else [],
            "guardrails": guardrails,
            "blocked_wording_stripped": check.stripped,
            "suggested_action": ui["suggested_action"],
            "quick_replies": ui["quick_replies"],
        }

    def _audit(self, trace: Trace, ctx: CaseContext, r: Route, masked: str, reply: dict[str, Any], meta: dict[str, Any]) -> None:
        self.audit.record(
            "chat",
            trace.trace_id,
            case_id=ctx.case_id,
            intent=r.intent,
            message_masked=masked,
            provider=meta["provider"],
            degraded=meta["degraded"],
            fact_ids=reply["fact_ids"],
            guardrails=reply["guardrails"],
        )
        trace.log("chat", case_id=ctx.case_id, intent=r.intent, provider=meta["provider"], degraded=meta["degraded"], ms=meta["latency_ms"])
