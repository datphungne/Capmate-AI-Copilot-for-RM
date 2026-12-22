"""Case tools: read-only views of the CaseContext that become the grounding payload of the LLM.

Guardrails live here as well as in the output guard: H3 (no product before RELEASED), BR-SCOPE-01 (scope
filter), US-10 (no enterprise product for HKD) and P08 (no credit product at all) are enforced by what the
tools return, so a real model never even sees a product it must not mention.
"""

from __future__ import annotations

from typing import Any

from app.context.models import CaseContext, Option
from app.textfmt import format_iso, plain_money, week_end, week_start
from app.tools.what_if import WhatIfParams, simulate

Tool = dict[str, Any]


def _range(k: int | None, asof: str) -> dict[str, str] | None:
    return None if k is None else {"start": week_start(k, asof), "end": week_end(k, asof)}


def _fid(ctx: CaseContext, suffix: str) -> str:
    return f"F-{ctx.case_id}-{suffix}"


def case_header(ctx: CaseContext) -> Tool:
    return {
        "case_id": ctx.case_id,
        "business_token": ctx.business_token,
        "kind": ctx.kind,
        "scope": ctx.scope,
        "case_state": ctx.case_state,
        "p08_triggered": ctx.p08.triggered,
    }


def cash_forecast(ctx: CaseContext) -> Tool:
    f = ctx.forecast
    ids = f.fact_ids
    return {
        "asof": f.asof,
        "b0": f.b0,
        "min_balance": f.min_balance,
        "min_week": f.min_week,
        "min_week_range": _range(f.min_week, f.asof),
        "safety_buffer": f.safety_buffer,
        "shortfall": f.shortfall,
        "need": f.need,
        "need_ceil": f.need_ceil,
        "first_neg_week": f.first_neg_week,
        "first_neg_range": _range(f.first_neg_week, f.asof),
        "neg_weeks": f.neg_weeks,
        "critical_date": f.critical_date,
        "slack_days": f.slack_days,
        "recovery_week": f.recovery_week,
        "recovery_range": _range(f.recovery_week, f.asof),
        "b26": f.b26,
        "fact_ids": ctx.valid_fact_ids(
            [ids.b0, ids.min_balance, ids.shortfall, ids.safety_buffer, ids.need, ids.slack, _fid(ctx, "CRIT"), _fid(ctx, "REC")]
        ),
    }


def product_allowed(ctx: CaseContext, option: Option | None) -> bool:
    """BR-SCOPE-01 + US-10: in scope, VPBank-only scope sees VPBank only, HKD never sees enterprise products."""
    if option is None or not option.in_scope:
        return False
    if ctx.scope == "vpbank" and not option.is_vpbank:
        return False
    return not (ctx.kind == "hkd" and option.segment == "doanh_nghiep")


def visible_product_ids(ctx: CaseContext) -> set[str]:
    """Products a customer reply may name: none under P08 or before RELEASED (H3), else scope-filtered."""
    if ctx.p08.triggered or not ctx.released:
        return set()
    return {o.product_id for o in ctx.options if product_allowed(ctx, o)}


def _plan(o: Option, q: float | None, cost: float | None) -> Tool:
    return {
        "product_id": o.product_id,
        "name": o.name,
        "lender": o.provider,
        "q": q,
        "cost": cost,
        "repayment": o.dated_repayment.model_dump() if o.dated_repayment else None,
    }


def financing_options(ctx: CaseContext) -> Tool:
    f = ctx.forecast
    ids = f.fact_ids
    needs_docs = bool(ctx.docs_summary.missing) or bool(ctx.contract_documents)
    base: Tool = {
        "need": f.need,
        "need_ceil": f.need_ceil,
        "shortfall": f.shortfall,
        "safety_buffer": f.safety_buffer,
        "critical_date": f.critical_date,
        "slack_days": f.slack_days,
        "needs_documents": needs_docs,
    }
    if not ctx.released:
        return {**base, "released": False, "fact_ids": ctx.valid_fact_ids([ids.need, ids.shortfall, ids.safety_buffer, ids.slack])}

    fact_ids: list[str | None] = [ids.need, _fid(ctx, "HEAD-Q"), _fid(ctx, "HEAD-COST")]
    plans: list[Tool] = []
    fallback = False
    if f.need > 0 and ctx.headline:
        for comp in ctx.headline.components:
            o = ctx.option(comp.product_id)
            if o is not None and product_allowed(ctx, o):
                fact_ids += o.fact_ids[:3]
                plans.append(_plan(o, comp.q, comp.cost))
    if f.need > 0 and not plans:
        fallback = True
        ranked = sorted((o for o in ctx.options if o.rank is not None and product_allowed(ctx, o)), key=lambda o: o.rank or 0)
        for o in ranked[:2]:
            fact_ids += o.fact_ids[:2]
            plans.append(_plan(o, o.q, o.cost))
    alt: Tool | None = None
    if ctx.scope == "market" and ctx.vpbank_alt:
        a = ctx.vpbank_alt
        o = ctx.option(a.product_id) if a.product_id else None
        if o is not None and product_allowed(ctx, o):
            fact_ids += a.fact_ids[:2]
            alt = {"product_id": o.product_id, "name": o.name, "q": a.q, "cost": a.cost, "score_delta": a.score_delta, "blocked_by": None}
        elif a.blocked_by:
            alt = {"product_id": None, "name": None, "q": None, "cost": None, "score_delta": None, "blocked_by": a.blocked_by}
    return {
        **base,
        "released": True,
        "scope": ctx.scope,
        "plans": plans,
        "fallback_ranking": fallback,
        "vpbank_alt": alt,
        "fact_ids": ctx.valid_fact_ids(fact_ids),
    }


# Generic non-credit levers used to guarantee the P08 minimum of three suggestions.
_P08_PADDING: tuple[dict[str, Any], ...] = (
    {
        "id": "LEVER-DEFER-AP",
        "title": "Thương lượng giãn hạn thanh toán với nhà cung cấp",
        "description": "Lùi thêm 2–3 tuần cho các khoản rơi vào tuần căng tiền.",
        "impact_vnd": 0,
        "impact_kind": "none",
        "is_scenario": True,
        "fact_id": None,
    },
    {
        "id": "LEVER-COLLECT-AR",
        "title": "Đẩy nhanh thu hồi công nợ phải thu",
        "description": "Ưu tiên nhắc nợ các khoản đã đến hạn và đề nghị chiết khấu nhỏ cho khách trả sớm.",
        "impact_vnd": 0,
        "impact_kind": "none",
        "is_scenario": True,
        "fact_id": None,
    },
    {
        "id": "LEVER-CUT-OPEX",
        "title": "Rà soát chi phí vận hành không thiết yếu",
        "description": "Tạm hoãn các khoản chi chưa cấp thiết trong các tuần thiếu hụt.",
        "impact_vnd": 0,
        "impact_kind": "none",
        "is_scenario": True,
        "fact_id": None,
    },
)


def non_credit_levers(ctx: CaseContext) -> Tool:
    f = ctx.forecast
    ids = f.fact_ids
    p = ctx.profile
    levers = [lv.model_dump() for lv in ctx.non_credit_levers]
    if ctx.p08.triggered:
        present = {lv["id"] for lv in levers}
        for extra in _P08_PADDING:
            if len(levers) >= 3:
                break
            if extra["id"] not in present:
                levers.append(dict(extra))
    out: Tool = {
        "p08": ctx.p08.triggered,
        "levers": levers,
        "need": f.need,
        "need_ceil": f.need_ceil,
        "shortfall": f.shortfall,
        "safety_buffer": f.safety_buffer,
        "fact_ids": ctx.valid_fact_ids([ids.need, ids.shortfall, ids.safety_buffer, ids.b0]),
    }
    if ctx.p08.triggered:
        out.update(
            {
                "margin_gap": ctx.p08.margin_gap,
                "gross_margin": p.gross_margin,
                "opex_ratio": p.opex_ratio,
                "opex_monthly": ctx.p08.opex_monthly,
                "collateral_value": p.collateral_value,
                "fact_ids": ctx.valid_fact_ids([ctx.p08.fact_id, ids.need, ids.shortfall, ids.min_balance]),
            }
        )
    return out


def documents_checklist(ctx: CaseContext) -> Tool:
    items: list[Tool] = []
    so = ctx.profile.sales_order
    if ctx.contract_documents:
        for c in ctx.contract_documents:
            items.append({"kind": "contract", **c.model_dump()})
    elif so:
        items.append({"kind": "order", "delivery_date": so.delivery_date, "collection_date": so.collection_date})
    items += [{"kind": "missing", "title": m} for m in ctx.docs_summary.missing]
    if ctx.inventory_certification_needed:
        items.append({"kind": "inventory"})
    return {
        "verified": ctx.docs_summary.verified,
        "total": ctx.docs_summary.total,
        "documents": [d.model_dump() for d in ctx.documents],
        "upload_items": items,
        "fact_ids": ctx.valid_fact_ids([_fid(ctx, "E"), ctx.forecast.fact_ids.need]),
    }


def clarifying_questions(ctx: CaseContext) -> Tool:
    """H2: at most 3 questions. Curated demo questions first, else derived from the profile."""
    p = ctx.profile
    questions: list[str]
    if ctx.clarifying_questions:
        questions = [q.text if q.text.endswith("?") else f"{q.text}?" for q in ctx.clarifying_questions]
    else:
        questions = []
        if p.sales_order:
            questions.append(
                f"Hợp đồng/đơn hàng trị giá {plain_money(p.sales_order.value)} dự kiến thu tiền ngày "
                f"{format_iso(p.sales_order.collection_date)} đã có xác nhận từ bên mua chưa?"
            )
        if p.overdue_ar.amount > 0:
            questions.append(
                f"Khoản công nợ quá hạn {plain_money(p.overdue_ar.amount)} ({p.overdue_ar.count} hoá đơn) "
                "có lịch thu tiền dự kiến trong 2–4 tuần tới không?"
            )
        if ctx.docs_summary.missing:
            questions.append(f"Khi nào bạn có thể bổ sung {' và '.join(ctx.docs_summary.missing[:2])} để nâng điểm hồ sơ?")
        if not questions:
            questions.append("Bạn có khoản chi lớn đột xuất hoặc kế hoạch thu hồi công nợ sớm nào trong 4 tuần tới cần cập nhật vào dự báo không?")
    return {
        "curated": bool(ctx.clarifying_questions),
        "ar_conflict": ctx.ar_conflict.model_dump() if ctx.ar_conflict else None,
        "questions": questions[:3],
        "fact_ids": ctx.valid_fact_ids([ctx.forecast.fact_ids.need, _fid(ctx, "E"), ctx.forecast.fact_ids.slack]),
    }


def repayment_sources(ctx: CaseContext) -> Tool:
    f = ctx.forecast
    p = ctx.profile
    return {
        "sales_order": p.sales_order.model_dump() if p.sales_order else None,
        "confirmed_ar": p.confirmed_ar,
        "export_docs": p.export_docs,
        "recovery_week": f.recovery_week,
        "recovery_range": _range(f.recovery_week, f.asof),
        "safety_buffer": f.safety_buffer,
        "b26": f.b26,
        "fact_ids": ctx.valid_fact_ids([f.fact_ids.need, f.fact_ids.safety_buffer, _fid(ctx, "REC"), _fid(ctx, "B26"), f.fact_ids.slack]),
    }


def hkd_guidance(ctx: CaseContext) -> Tool:
    p = ctx.profile
    f = ctx.forecast
    pillars = [
        {"key": "bank_flow", "ok": p.has_statement, "inflow_26w": p.inflow_26w},
        {"key": "pos_einvoice", "ok": p.einvoice},
        {"key": "tax_revenue", "ok": p.has_tax_return, "revenue_12m": p.revenue_12m},
        {"key": "cic_assets", "ok": p.cic_group <= 2 and not p.overdue_debt_flag, "cic_group": p.cic_group, "collateral_value": p.collateral_value},
    ]
    products: list[Tool] | None = None
    if ctx.released and not ctx.p08.triggered:
        products = [
            {"product_id": o.product_id, "name": o.name}
            for o in ctx.options
            if product_allowed(ctx, o) and o.segment != "doanh_nghiep" and o.overall == "PASS"
        ]
    return {
        "pillars": pillars,
        "ok_count": sum(1 for x in pillars if x["ok"]),
        "need": f.need,
        "need_ceil": f.need_ceil,
        "critical_date": f.critical_date,
        "released_products": products,
        "fact_ids": ctx.valid_fact_ids([f.fact_ids.need, f.fact_ids.b0, _fid(ctx, "E"), f.fact_ids.slack]),
    }


def what_if(ctx: CaseContext, params: WhatIfParams) -> Tool:
    f = ctx.forecast
    sim = simulate(ctx, params)
    return {
        "label": "simulated",
        "params": {"inflow_shift_weeks": params.inflow_shift_weeks, "extra_cost_vnd": params.extra_cost_vnd, "extra_cost_week": 2},
        "base": {"need": f.need, "need_ceil": f.need_ceil},
        "simulated": {
            "need": sim.need,
            "need_ceil": sim.need_ceil,
            "shortfall": sim.shortfall,
            "min_balance": sim.min_balance,
            "min_week": sim.min_week,
            "min_week_range": _range(sim.min_week, f.asof),
        },
        "delta_need": sim.need - f.need,
        "fact_ids": ctx.valid_fact_ids([f.fact_ids.need, f.fact_ids.min_balance, f.fact_ids.safety_buffer]),
    }


def general_summary(ctx: CaseContext) -> Tool:
    f = ctx.forecast
    return {
        "p08": ctx.p08.triggered,
        "need": f.need,
        "need_ceil": f.need_ceil,
        "critical_date": f.critical_date,
        "b0": f.b0,
        "docs_verified": ctx.docs_summary.verified,
        "docs_total": ctx.docs_summary.total,
        "fact_ids": ctx.valid_fact_ids(
            [f.fact_ids.b0, f.fact_ids.need, f.fact_ids.safety_buffer, ctx.p08.fact_id if ctx.p08.triggered else None, _fid(ctx, "E")]
        ),
    }


def injection_refusal(ctx: CaseContext) -> Tool:
    f = ctx.forecast
    return {
        "p08": ctx.p08.triggered,
        "released": ctx.released,
        "need": f.need if ctx.released and not ctx.p08.triggered else None,
        "need_ceil": f.need_ceil if ctx.released and not ctx.p08.triggered else None,
        "fact_ids": ctx.valid_fact_ids([ctx.p08.fact_id if ctx.p08.triggered else None, f.fact_ids.need]),
    }


def rm_options(ctx: CaseContext) -> Tool:
    """RM-facing comparison (drafts): every ranked or supplementary in-scope plan; nothing under P08."""
    if ctx.p08.triggered:
        return {
            "locked": True,
            "ranked": [],
            "supplementary": [],
            "headline": None,
            "vpbank_alt": None,
            "fact_ids": ctx.valid_fact_ids([ctx.p08.fact_id]),
        }

    def row(o: Option) -> Tool:
        return {
            "product_id": o.product_id,
            "lender": o.provider,
            "name": o.name,
            "stage1": o.stage1,
            "rank": o.rank,
            "q": o.q,
            "rate": o.rate,
            "cost": o.cost,
            "score": o.score,
            "fact_ids": ctx.valid_fact_ids([f"F-{ctx.case_id}-{o.product_id}-{s}" for s in ("Q", "RATE", "COST", "SCORE")]),
        }

    allowed = [o for o in ctx.options if product_allowed(ctx, o) and o.q is not None]
    ranked = sorted((o for o in allowed if o.rank is not None), key=lambda o: o.rank or 0)
    supplementary = [o for o in allowed if o.rank is None and o.role == "SUPPLEMENTARY" and o.stage1 != "BLOCKED"]
    headline = ctx.headline.model_dump() if ctx.headline else None
    alt = ctx.vpbank_alt.model_dump() if ctx.vpbank_alt else None
    return {
        "locked": False,
        "ranked": [row(o) for o in ranked[:3]],
        "supplementary": [row(o) for o in supplementary],
        "headline": headline,
        "vpbank_alt": alt,
        "decision": ctx.decision,
        "decision_reason": ctx.decision_reason,
        "fact_ids": ctx.valid_fact_ids([_fid(ctx, "HEAD-Q"), _fid(ctx, "HEAD-COST"), _fid(ctx, "DECISION")]),
    }


def cash_drivers(ctx: CaseContext) -> Tool:
    """Why cash runs short: largest outflow week up to the trough, payables due soon, overdue AR, P08 margin."""
    f = ctx.forecast
    p = ctx.profile
    upto = [w for w in f.weeks if w.k <= f.min_week] or f.weeks
    peak = max(upto, key=lambda w: w.outflow - w.inflow)
    return {
        "first_neg_week": f.first_neg_week,
        "first_neg_range": _range(f.first_neg_week, f.asof),
        "neg_weeks": f.neg_weeks,
        "peak_week": peak.k,
        "peak_net_outflow": peak.outflow - peak.inflow,
        "critical_date": f.critical_date,
        "slack_days": f.slack_days,
        "payables_soon": p.payables_soon.model_dump(),
        "overdue_ar": p.overdue_ar.model_dump(),
        "p08_triggered": ctx.p08.triggered,
        "margin_gap": ctx.p08.margin_gap,
        "gross_margin": p.gross_margin,
        "opex_ratio": p.opex_ratio,
        "fact_ids": ctx.valid_fact_ids([f"F-{ctx.case_id}-FIRSTNEG", f"F-{ctx.case_id}-NEGW", _fid(ctx, "CRIT"), f.fact_ids.slack, ctx.p08.fact_id]),
    }
