"""RM advisory draft: 9 sections rendered from the draft grounding payload, every figure cited with [F-...]."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from app.guardrails.wording import ADVISORY_NOTICE_TEXT
from app.textfmt import fmt_number, format_iso, format_range, pct, plain_money, vnd_full, vnd_short

G = dict[str, Any]

SECTIONS: tuple[tuple[str, str], ...] = (
    ("summary", "1. Tóm tắt hồ sơ"),
    ("cash_need", "2. Nhu cầu dòng tiền"),
    ("cause", "3. Nguyên nhân thiếu hụt"),
    ("options_compared", "4. So sánh phương án"),
    ("recommendation", "5. Khuyến nghị"),
    ("repayment_source", "6. Nguồn trả nợ"),
    ("non_credit_levers", "7. Đòn bẩy phi tín dụng"),
    ("documents", "8. Giấy tờ theo Thông tư 39"),
    ("caveats", "9. Lưu ý và giới hạn"),
)
SECTION_KEYS = tuple(k for k, _ in SECTIONS)
SECTION_TITLES = dict(SECTIONS)
DECISION_LABELS = {
    "NO_ACTION": "không cần hành động (N = 0)",
    "BUFFER_ONLY": "chỉ bổ sung đệm an toàn",
    "BORROW": "có phương án vay đầy đủ",
    "NON_CREDIT": "chỉ giải pháp phi tín dụng",
    "COMBINED": "kết hợp nhiều nguồn",
    "DO_NOT_BORROW": "không nên vay thêm (P08)",
    "CONDITIONAL": "có điều kiện cần bổ sung",
    "NO_FEASIBLE_PLAN": "chưa có phương án khả thi",
    "INSUFFICIENT_DATA": "thiếu dữ liệu",
}


def _cite(g: G, *fids: str | None) -> str:
    allowed = set(g["allowed_fact_ids"])
    ids = [f for f in fids if f and f in allowed]
    return "".join(f" [{f}]" for f in ids)


def _fid(g: G, suffix: str) -> str:
    return f"F-{g['case']['case_id']}-{suffix}"


def summary(g: G, detailed: bool) -> str:
    c, f = g["case"], g["tools"]["cash_forecast"]
    decision = c["decision"]
    text = (
        f"Hồ sơ {c['business_token']} ({c['segment'] or 'chưa rõ ngành'}, phạm vi {'tư vấn VPBank' if c['scope'] == 'vpbank' else 'thị trường'}"
        f"{', hộ kinh doanh' if c['kind'] == 'hkd' else ''}): nhãn quyết định {decision} — {DECISION_LABELS.get(decision, decision)}."
        f"{_cite(g, _fid(g, 'DECISION'))} Nhu cầu vốn bổ sung N {vnd_short(f['need'])}{_cite(g, _fid(g, 'N'))}, số dư thấp nhất "
        f"{vnd_short(f['min_balance'])} ở tuần {f['min_week']}{_cite(g, _fid(g, 'MINB'))}."
    )
    if c["p08_triggered"]:
        text += f" Hồ sơ kích hoạt khoá P08 DO_NOT_BORROW{_cite(g, _fid(g, 'P08'))}."
    if detailed and f["critical_date"]:
        text += f" Hạn thanh toán quan trọng {format_iso(f['critical_date'])}{_cite(g, _fid(g, 'CRIT'))}."
    return text


def cash_need(g: G, detailed: bool) -> str:
    f = g["tools"]["cash_forecast"]
    rng = f["min_week_range"]
    text = (
        f"B(0) = {vnd_full(f['b0'])}{_cite(g, _fid(g, 'B0'))}; min B(k) = {vnd_full(f['min_balance'])} tại tuần {f['min_week']} "
        f"({format_range(rng['start'], rng['end'])}){_cite(g, _fid(g, 'MINB'))}; đệm an toàn S = {vnd_full(f['safety_buffer'])}"
        f"{_cite(g, _fid(g, 'S'))}; thiếu hụt F = {vnd_full(f['shortfall'])}{_cite(g, _fid(g, 'F'))}; nhu cầu N = {vnd_full(f['need'])}"
        f"{_cite(g, _fid(g, 'N'))} (hiển thị làm tròn {plain_money(f['need_ceil'])})."
    )
    if detailed:
        text += f" Số tuần số dư âm: {f['neg_weeks']}; số dư cuối tuần 26: {vnd_full(f['b26'])}{_cite(g, _fid(g, 'B26'))}."
    return text


def cause(g: G, detailed: bool) -> str:
    d = g["tools"]["cash_drivers"]
    parts = []
    if d["first_neg_week"] is not None:
        r = d["first_neg_range"]
        parts.append(
            f"Số dư bắt đầu âm từ tuần {d['first_neg_week']} ({format_range(r['start'], r['end'])}){_cite(g, _fid(g, 'FIRSTNEG'))}, "
            f"tổng cộng {d['neg_weeks']} tuần âm{_cite(g, _fid(g, 'NEGW'))}."
        )
    else:
        parts.append("Số dư không âm trong 26 tuần; nhu cầu chỉ đến từ việc giữ đệm an toàn.")
    if d["peak_net_outflow"] > 0:
        parts.append(f"Tuần chi ròng lớn nhất trước điểm đáy là tuần {d['peak_week']} (chi ròng {vnd_short(d['peak_net_outflow'])}).")
    ps = d["payables_soon"]
    if ps["amount"] > 0:
        first = f", gần nhất {format_iso(ps['first_date'])}" if ps["first_date"] else ""
        parts.append(f"Có {ps['count']} khoản phải trả sắp đến hạn tổng {vnd_short(ps['amount'])}{first}.")
    if d["critical_date"]:
        parts.append(
            f"Hạn thanh toán quan trọng {format_iso(d['critical_date'])}{_cite(g, _fid(g, 'CRIT'))}, còn {d['slack_days']} ngày"
            f"{_cite(g, _fid(g, 'SLACK'))}."
        )
    if d["p08_triggered"]:
        parts.append(
            f"Biên lãi gộp {pct(d['gross_margin'])} thấp hơn tỷ lệ chi phí vận hành {pct(d['opex_ratio'])} "
            f"(chênh {pct(d['margin_gap'], 2)}){_cite(g, _fid(g, 'P08'))}: thiếu tiền mang tính cấu trúc, không phải thời vụ."
        )
    if detailed and d["overdue_ar"]["amount"] > 0:
        parts.append(f"Công nợ quá hạn {vnd_short(d['overdue_ar']['amount'])} ({d['overdue_ar']['count']} khoản) làm chậm dòng tiền vào.")
    return " ".join(parts)


def _option_line(g: G, o: G) -> str:
    rank = f"#{o['rank']}" if o["rank"] is not None else "Bổ trợ"
    fid = f"{_fid(g, o['product_id'])}"
    rate = f", lãi suất {pct(o['rate'], 2)}{_cite(g, fid + '-RATE')}" if o["rate"] is not None else ""
    score = f", điểm {fmt_number(o['score'], 2)}{_cite(g, fid + '-SCORE')}" if o["score"] is not None else ""
    return (
        f"- {rank} {o['product_id']} ({o['lender']}) — {o['stage1']}: số tiền {vnd_short(o['q'])}{_cite(g, fid + '-Q')}"
        f"{rate}, chi phí chỉ báo {vnd_short(o['cost'])}{_cite(g, fid + '-COST')}{score}."
    )


def options_compared(g: G, detailed: bool) -> str:
    t = g["tools"]["rm_options"]
    if t["locked"]:
        return f"Không so sánh sản phẩm tín dụng: khoá P08 DO_NOT_BORROW{_cite(g, _fid(g, 'P08'))} chặn toàn bộ đề xuất tín dụng (0 sản phẩm)."
    rows = t["ranked"] + (t["supplementary"] if detailed or not t["ranked"] else t["supplementary"][:1])
    if not rows:
        return "Không có sản phẩm trong phạm vi vượt qua Phụ lục A và kiểm tra tính khả thi."
    return "\n".join(["Các phương án trong phạm vi (xếp hạng Stage 2):", *(_option_line(g, o) for o in rows)])


def recommendation(g: G, detailed: bool) -> str:
    t = g["tools"]["rm_options"]
    if t["locked"]:
        return (
            f"DO_NOT_BORROW{_cite(g, _fid(g, 'P08'))}: không đề xuất khoản vay mới. Tập trung các đòn bẩy phi tín dụng ở mục 7 và theo dõi "
            "lộ trình cải thiện biên lợi nhuận trước khi cân nhắc tín dụng trở lại."
        )
    head = t["headline"]
    lines = []
    if head:
        parts = [f"{c['product_id']} {vnd_short(c['q'])}{_cite(g, _fid(g, c['product_id'] + '-Q'))}" for c in head["components"]]
        lines.append(
            f"Phương án đề xuất để RM rà soát: {' + '.join(parts)}; tổng {vnd_short(head['total_q'])}{_cite(g, _fid(g, 'HEAD-Q'))}, chi phí "
            f"chỉ báo {vnd_short(head['total_cost'])}{_cite(g, _fid(g, 'HEAD-COST'))}."
        )
    alt = t["vpbank_alt"]
    if alt and alt["product_id"]:
        delta = f" (chênh {fmt_number(alt['score_delta'], 2)} điểm so với #1)" if alt["score_delta"] is not None else ""
        lines.append(f"Phương án VPBank thay thế: {alt['product_id']} {vnd_short(alt['q'])}{_cite(g, _fid(g, alt['product_id'] + '-Q'))}{delta}.")
    elif alt and alt["blocked_by"]:
        lines.append(f"Phương án VPBank thay thế chưa khả dụng: {alt['blocked_by']}.")
    lines.append(f"Cơ sở: {t['decision_reason']}")
    return "\n".join(lines)


def repayment_source(g: G, detailed: bool) -> str:
    t = g["tools"]["repayment_sources"]
    parts = []
    so = t["sales_order"]
    if so:
        parts.append(
            f"Hợp đồng/đơn hàng đã ký giá trị {vnd_short(so['value'])}{_cite(g, _fid(g, 'DOC-VALUE'))}, giao hàng {format_iso(so['delivery_date'])}, "
            f"thu tiền {format_iso(so['collection_date'])}{_cite(g, _fid(g, 'DOC-COLLECT'))}."
        )
    if t["confirmed_ar"] > 0:
        parts.append(f"Công nợ bên mua đã xác nhận {vnd_short(t['confirmed_ar'])}{_cite(g, _fid(g, 'CONF'))}.")
    if t["export_docs"] > 0:
        parts.append(f"Bộ chứng từ xuất khẩu {vnd_short(t['export_docs'])}.")
    if t["recovery_week"] is not None:
        r = t["recovery_range"]
        parts.append(
            f"Số dư phục hồi trên đệm an toàn tại tuần {t['recovery_week']} ({format_range(r['start'], r['end'])}){_cite(g, _fid(g, 'REC'))}."
        )
    else:
        parts.append("Số dư chưa tự phục hồi trên đệm an toàn trong 26 tuần; cần chứng từ thu tiền có ngày cụ thể.")
    if detailed or not parts:
        parts.append(f"Số dư cuối tuần 26: {vnd_full(t['b26'])}{_cite(g, _fid(g, 'B26'))}.")
    return " ".join(parts)


def non_credit_levers(g: G, detailed: bool) -> str:
    t = g["tools"]["non_credit_levers"]
    if not t["levers"]:
        return "Không có đòn bẩy phi tín dụng đáng kể ngoài theo dõi lịch thu công nợ và giữ đệm an toàn 14 ngày chi phí vận hành."
    lines = []
    for i, lv in enumerate(t["levers"], start=1):
        impact = ""
        if lv["impact_vnd"] > 0:
            unit = "/tháng (kịch bản)" if lv["impact_kind"] == "monthly" else ""
            impact = f": khoảng {vnd_short(lv['impact_vnd'])}{unit}{_cite(g, lv['fact_id'])}"
        desc = f" — {lv['description']}" if detailed or t["p08"] else ""
        lines.append(f"{i}. {lv['title']}{impact}{desc}")
    return "\n".join(lines)


def documents(g: G, detailed: bool) -> str:
    t = g["tools"]["documents_checklist"]
    lines = [f"Đã xác minh {t['verified']}/{t['total']} tài liệu{_cite(g, _fid(g, 'E'))}."]
    for item in t["upload_items"]:
        if item["kind"] == "contract":
            lines.append(
                f"- Hợp đồng {item['document_id']}: giá trị {vnd_full(item['value_vnd'])}{_cite(g, _fid(g, 'DOC-VALUE'))}, chi phí "
                f"{vnd_full(item['cost_vnd'])}{_cite(g, _fid(g, 'DOC-COST'))}, thu tiền {format_iso(item['collection_date'])} (OCR, RM xác nhận)."
            )
        elif item["kind"] == "order":
            lines.append(f"- Đơn hàng đã ký: giao {format_iso(item['delivery_date'])}, thu {format_iso(item['collection_date'])}.")
        elif item["kind"] == "missing":
            lines.append(f"- Còn thiếu: {item['title']}.")
        else:
            lines.append("- Cần danh sách hàng tồn kho được chứng nhận (Tier C lên Tier B).")
    if detailed:
        lines += [f"- {d['title']}: {d['status']}" for d in t["documents"]]
    return "\n".join(lines)


def caveats(g: G, detailed: bool) -> str:
    c = g["case"]
    lines = [
        "Bản nháp tư vấn ở trạng thái DRAFT_PENDING_RM_REVIEW; bộ phận tín dụng thẩm định độc lập, "
        "khách hàng chỉ nhận nội dung sau khi RM phát hành.",
        "Mọi số liệu lấy từ Fact Store của hồ sơ; kết quả What-If là mô phỏng tham khảo, không thay đổi dự báo chính thức.",
    ]
    if c["kind"] == "hkd":
        lines.append("Hộ kinh doanh: không áp dụng sản phẩm chỉ dành cho doanh nghiệp (US-10).")
    if detailed:
        lines.append("Bằng chứng Tier C (sao kê ngân hàng khác, hàng tồn chưa chứng nhận) chỉ để tham khảo cho tới khi được xác minh.")
    lines.append(f"{ADVISORY_NOTICE_TEXT}.")
    return "\n".join(lines)


RENDERERS: dict[str, Callable[[G, bool], str]] = {
    "summary": summary,
    "cash_need": cash_need,
    "cause": cause,
    "options_compared": options_compared,
    "recommendation": recommendation,
    "repayment_source": repayment_source,
    "non_credit_levers": non_credit_levers,
    "documents": documents,
    "caveats": caveats,
}


def render_draft(g: G) -> list[dict[str, str]]:
    detailed = set(g.get("detailed_sections") or [])
    sections = []
    for key in SECTION_KEYS:
        text = RENDERERS[key](g, key in detailed)
        if key in detailed:
            text += "\n(Đã cập nhật theo phản hồi của RM.)"
        sections.append({"key": key, "text": text})
    return sections
