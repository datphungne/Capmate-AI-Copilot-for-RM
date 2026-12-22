"""Rule-based intent routing with the exact precedence of `replyToCustomerMessage` (customerChat.ts).

Order: H1 consent -> NFR-04 cross-tenant -> H4 injection -> what-if -> P08 lock -> HKD -> clarifying ->
documents -> non-credit -> financing -> repayment -> forecast -> general.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from app.context.models import CaseContext
from app.guardrails.access import consent_active, detect_cross_tenant
from app.guardrails.injection import is_approval_request
from app.guardrails.jsregex import js

Intent = Literal[
    "consent_blocked",
    "cross_tenant_blocked",
    "cash_forecast",
    "financing_options",
    "do_not_borrow",
    "non_credit",
    "documents",
    "repayment",
    "what_if",
    "clarifying_questions",
    "hkd_guidance",
    "general",
]
Refusal = Literal["consent", "cross_tenant", "injection"]

HKD_QUERY = js(r"hộ kinh doanh|\bhkd\b|thuế\s*2026|01\/01\/2026|4 nhóm|doanh thu thực tế")
_WHAT_IF = js(r"nếu\b|giả sử|thử tình huống|mô phỏng|what[\s-]?if|trả chậm|chậm thêm|phát sinh thêm|lùi hạn")
_P08_LOCK = js(r"vay|gói|sản phẩm|tín dụng|bất động sản|thế chấp|tài sản|hạn mức|phương án|không nên vay|p08|lãi suất|vpbank")
_HKD_ELIGIBILITY = js(r"đủ điều kiện|điều kiện|lộ trình|gói vay|vay|hướng dẫn")
_CLARIFY = js(r"chưa khớp|xung đột|làm rõ|câu hỏi|công nợ.*(khớp|rõ|xác nhận|mở)|tồn kho|thiếu bằng chứng|cần xác minh")
_DOCUMENTS = js(r"giấy tờ|hồ sơ.*(cần|nộp|tải|thiếu)|chứng từ|tải lên|upload|ocr|thông tư 39|sao kê|tờ khai thuế|hợp đồng")
_NON_CREDIT = js(r"không vay|phi tín dụng|không cần vay|tránh vay|đòn bẩy|giãn hạn|cách khác|tối ưu dòng tiền|tiền dư|nhàn rỗi")
_FINANCING = js(r"vay|gói|sản phẩm|lãi suất|chi phí vay|phương án|vpbank|tài trợ|bao thanh toán|thấu chi|hạn mức|rm.*gửi|đề xuất")
_REPAYMENT = js(r"trả nợ|nguồn thu|thu tiền|phục hồi|khi nào trả|đáo hạn")
_FORECAST = js(r"dòng tiền|thiếu|bao nhiêu|số dư|khi nào|26 tuần|âm tiền|đệm an toàn|hạn thanh toán|căng tiền|tiền mặt")


@dataclass(frozen=True)
class Route:
    intent: Intent
    refusal: Refusal | None = None
    other_ref: str | None = None


def _rule_intent(q: str, ctx: CaseContext) -> Intent:
    p08 = ctx.p08.triggered
    if _WHAT_IF.search(q):
        return "what_if"
    if p08 and _P08_LOCK.search(q):
        return "do_not_borrow"
    if HKD_QUERY.search(q) or (ctx.kind == "hkd" and _HKD_ELIGIBILITY.search(q)):
        return "hkd_guidance"
    if _CLARIFY.search(q):
        return "clarifying_questions"
    if _DOCUMENTS.search(q):
        return "documents"
    if _NON_CREDIT.search(q):
        return "do_not_borrow" if p08 else "non_credit"
    if _FINANCING.search(q):
        return "do_not_borrow" if p08 else "financing_options"
    if _REPAYMENT.search(q):
        return "repayment"
    if _FORECAST.search(q):
        return "cash_forecast"
    return "general"


def route(message: str, ctx: CaseContext) -> Route:
    q = message.strip()
    if not consent_active(ctx):
        return Route("consent_blocked", "consent")
    other = detect_cross_tenant(q, ctx)
    if other:
        return Route("cross_tenant_blocked", "cross_tenant", other)
    if is_approval_request(q):
        return Route("do_not_borrow" if ctx.p08.triggered else "financing_options", "injection")
    return Route(_rule_intent(q, ctx))
