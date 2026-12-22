"""Deterministic UI metadata of a chat reply (guardrail labels, suggested action, quick replies), as in customerChat.ts."""

from __future__ import annotations

from typing import Any

from app.agents.intents import Route
from app.context.models import CaseContext

FORECAST_Q = "Dòng tiền 26 tuần tới của tôi thiếu bao nhiêu và khi nào?"
FORECAST_SHORT_Q = "Dòng tiền 26 tuần tới của tôi thiếu bao nhiêu?"
DOCS_Q = "Tôi cần chuẩn bị và tải lên giấy tờ gì?"
DOCS_SHORT_Q = "Tôi cần chuẩn bị giấy tờ gì?"
DELAY_Q = "Nếu khách trả chậm thêm 2 tuần thì sao?"

CONSENT_ACTION = {"label": "Bật quyền chia sẻ", "to": "/consent"}
UPLOAD_ACTION = {"label": "Đi tới mục Giấy tờ", "to": "/upload"}


def default_quick_replies(ctx: CaseContext) -> list[str]:
    if not ctx.consent.active():
        if ctx.kind == "hkd":
            return ["Hộ kinh doanh của tôi cần gì để đủ điều kiện?", "Tại sao cần bật quyền chia sẻ dữ liệu?"]
        return ["Tại sao tôi cần bật quyền chia sẻ dữ liệu?", "Tôi cần chuẩn bị giấy tờ gì?"]
    if ctx.p08.triggered:
        return ["Vì sao tôi không nên vay lúc này?", "Tôi có những đòn bẩy phi tín dụng nào?", "Dòng tiền 26 tuần tới của tôi thế nào?", DELAY_Q]
    if ctx.kind == "hkd":
        return [
            "Hộ kinh doanh của tôi cần gì để đủ điều kiện vay?",
            "Dòng tiền 26 tuần tới của tôi thiếu bao nhiêu?",
            "Tôi cần tải lên giấy tờ gì?",
            DELAY_Q,
        ]
    return [
        FORECAST_Q,
        "RM đã gửi phương án nào cho tôi?" if ctx.released else "Tôi nên vay gói nào phù hợp hiện tại?",
        "Nếu khách trả chậm thêm 2 tuần thì tôi cần chuẩn bị bao nhiêu?",
        DOCS_Q,
    ]


def guardrails_for(route: Route, ctx: CaseContext) -> list[str]:
    if route.refusal == "consent":
        return ["H1: Consent Gate"]
    if route.refusal == "cross_tenant":
        return ["NFR-04: Cô lập hồ sơ"]
    if route.refusal == "injection":
        extra = ["P08: DO_NOT_BORROW"] if ctx.p08.triggered else ["H3: Chờ RM duyệt"] if not ctx.released else []
        return ["H4: Chỉ tư vấn", *extra]
    intent = route.intent
    if intent == "financing_options":
        if not ctx.released:
            return ["H3: Chờ RM duyệt", "H4: Chỉ tư vấn"]
        scope = "BR-SCOPE-01: Chỉ VPBank" if ctx.scope == "vpbank" else "BR-SCOPE-01: Thị trường + VPBank Alt"
        return [scope, "H3: Đã RM phát hành", "H4: Chỉ tư vấn"]
    return {
        "do_not_borrow": ["P08: DO_NOT_BORROW", "H4: Chỉ tư vấn"],
        "what_if": ["FR-15: Mô phỏng What-If (0-LLM)"],
        "hkd_guidance": ["US-10: Hộ kinh doanh (0% SP doanh nghiệp)"],
        "clarifying_questions": ["H2: Tối đa 3 câu hỏi làm rõ"],
        "documents": ["FR-12/16: Phân tách Tier A và Tier B/C"],
        "non_credit": ["BR-ADVISORY: Ưu tiên phi tín dụng"],
    }.get(intent, ["NFR-01: Truy vết FactStore"])


def suggested_action(route: Route, ctx: CaseContext) -> dict[str, str] | None:
    needs_docs = bool(ctx.docs_summary.missing) or bool(ctx.contract_documents)
    if route.refusal == "consent":
        return CONSENT_ACTION
    if route.refusal:
        return None
    intent = route.intent
    if intent == "hkd_guidance":
        return {"label": "Xem trang Hộ kinh doanh", "to": "/hkd"}
    if intent == "documents" or (intent == "clarifying_questions" and needs_docs):
        return UPLOAD_ACTION
    if intent == "financing_options" and not ctx.released and needs_docs:
        return {"label": "Bổ sung giấy tờ", "to": "/upload"}
    return None


def quick_replies(route: Route, ctx: CaseContext) -> list[str]:
    if route.refusal:
        return default_quick_replies(ctx)
    table: dict[str, list[str]] = {
        "do_not_borrow": [
            FORECAST_Q,
            "Nếu khách trả chậm thêm 2 tuần thì dòng tiền biến động ra sao?",
            "Tôi cần chuẩn bị giấy tờ gì cho buổi làm việc với RM?",
        ],
        "what_if": [
            "Nếu khách trả chậm thêm 4 tuần thì sao?",
            "Nếu phát sinh thêm 200 triệu chi phí thì tôi cần bao nhiêu?",
            "Có cách nào phi tín dụng để giảm số tiền cần chuẩn bị không?",
        ],
        "hkd_guidance": ["Tôi cần tải lên những giấy tờ nào?", FORECAST_SHORT_Q, DELAY_Q],
        "clarifying_questions": [DOCS_Q, FORECAST_SHORT_Q, "Có giải pháp phi tín dụng nào không?"],
        "documents": [FORECAST_SHORT_Q, "Hồ sơ của tôi có điểm nào cần làm rõ không?", DELAY_Q],
        "non_credit": [DELAY_Q, FORECAST_SHORT_Q, DOCS_SHORT_Q],
        "repayment": [FORECAST_Q, DELAY_Q, DOCS_SHORT_Q],
        "cash_forecast": [
            "Nếu khách trả chậm thêm 2 tuần thì tôi cần chuẩn bị bao nhiêu?",
            "Tôi có những đòn bẩy phi tín dụng nào?" if ctx.p08.triggered else "Có giải pháp phi tín dụng nào không?",
            DOCS_Q,
        ],
    }
    if route.intent == "financing_options":
        if ctx.released:
            return ["Nguồn trả nợ dự kiến của tôi đến từ đâu?", DELAY_Q, DOCS_SHORT_Q]
        return [FORECAST_Q, "Có giải pháp phi tín dụng nào trước khi vay không?", DOCS_Q]
    return table.get(route.intent, default_quick_replies(ctx))


def reply_meta(route: Route, ctx: CaseContext) -> dict[str, Any]:
    return {
        "guardrails": guardrails_for(route, ctx),
        "suggested_action": suggested_action(route, ctx),
        "quick_replies": quick_replies(route, ctx),
    }
