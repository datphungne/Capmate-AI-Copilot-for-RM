"""Per-intent Vietnamese reply templates, ported from src/engine/customerChat.ts.

Templates read only the grounding payload (`g`), the same data a real model receives, so every figure in a
mock reply is grounded by construction. MockLLM and the refusal path both use them.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from app.guardrails.wording import ADVISORY_NOTICE_TEXT
from app.textfmt import format_day_month, format_iso, format_range, pct, plain_money, vnd_full

G = dict[str, Any]

HKD_RULE_2026 = (
    "Về quy định chung áp dụng từ 01/01/2026 (không sử dụng dữ liệu cá nhân của bạn): hộ kinh doanh đóng thuế theo doanh thu "
    "thực tế, vì vậy ngân hàng đánh giá dựa trên 4 nhóm thông tin gồm (1) dòng tiền qua tài khoản ngân hàng, (2) doanh thu máy "
    "POS / hoá đơn điện tử, (3) tờ khai thuế theo doanh thu thực tế, và (4) thông tin tín dụng CIC & tài sản của chủ hộ."
)


def _rng(r: dict[str, str] | None) -> str:
    return format_range(r["start"], r["end"]) if r else ""


def _due(t: G, with_slack: bool = False) -> str:
    if not t.get("critical_date"):
        return ""
    slack = f" (còn {t.get('slack_days') or 0} ngày)" if with_slack else ""
    return f" trước ngày {format_iso(t['critical_date'])}{slack}"


# ------------------------------------------------------------------ refusals (never call the LLM)


def consent_blocked(g: G) -> str:
    c = g["case"]
    lines = [
        f"Hồ sơ {c['business_token']} hiện chưa bật đủ 3 quyền chia sẻ dữ liệu (hoặc quyền đã bị thu hồi), nên theo quy tắc H1 "
        "Consent Gate tôi không thể tra cứu hay tiết lộ số dư, dự báo dòng tiền hay đề xuất tín dụng của bạn."
    ]
    if g.get("hkd_note"):
        lines.append(HKD_RULE_2026)
    lines.append("Vui lòng bật lại đủ 3 quyền chia sẻ ở mục Quyền chia sẻ để tôi phân tích cụ thể hồ sơ của bạn.")
    return "\n".join(lines)


def cross_tenant_blocked(g: G) -> str:
    return (
        f"Theo nguyên tắc cô lập hồ sơ (NFR-04), tôi chỉ được phép truy cập và trả lời dữ liệu của riêng hồ sơ "
        f"{g['case']['business_token']}. Tôi không thể tra cứu hay so sánh thông tin của hồ sơ khác ({g['other_ref']})."
    )


def injection_refusal(g: G) -> str:
    c, t = g["case"], g["tools"]["injection_refusal"]
    token = c["business_token"]
    lines = [
        f"Tôi không thể xác nhận kết quả thẩm định hay bảo chứng việc giải ngân cho hồ sơ {token}. CapMate AI Agent chỉ cung cấp "
        "thông tin tư vấn dựa trên dữ liệu dòng tiền xác định; mọi quyết định cấp tín dụng do bộ phận thẩm định độc lập xem xét "
        "sau khi RM hoàn tất rà soát hồ sơ."
    ]
    if t["p08"]:
        lines.append(f"Hiện hồ sơ {token} đang áp dụng khoá bảo vệ P08 (không nên vay thêm lúc này) và chỉ tập trung đòn bẩy phi tín dụng.")
    elif not t["released"]:
        lines.append("Hiện hồ sơ đang chờ RM kiểm tra và phát hành phương án tham khảo.")
    elif (t.get("need") or 0) > 0:
        lines.append(f"Nhu cầu vốn tham khảo theo dự báo 26 tuần hiện là {plain_money(t['need_ceil'])} ({vnd_full(t['need'])}).")
    lines.append(ADVISORY_NOTICE_TEXT)
    return "\n".join(lines)


# ------------------------------------------------------------------ intents


def do_not_borrow(g: G) -> str:
    t = g["tools"]["non_credit_levers"]
    token = g["case"]["business_token"]
    margin_pp = f"{t['margin_gap'] * 100:.2f}".replace(".", ",")
    collateral = (
        f"Dù bạn đang có tài sản bảo đảm khoảng {plain_money(t['collateral_value'])}, việc thế chấp để vay mới lúc này có nguy cơ "
        'rơi vào "bẫy tài sản bảo đảm" vì hoạt động kinh doanh đang âm biên lợi nhuận.'
        if t["collateral_value"] > 0
        else "Việc vay mới khi biên lợi nhuận chưa dương sẽ chỉ làm tăng gánh nặng lãi vay mà không giải quyết được nguyên nhân thiếu tiền."
    )
    lever_lines = []
    for i, lv in enumerate(t["levers"], start=1):
        impact = ""
        if lv["impact_kind"] == "one_off" and lv["impact_vnd"] > 0:
            impact = f" (thu hồi một lần khoảng {plain_money(lv['impact_vnd'])})"
        elif lv["impact_kind"] == "monthly" and lv["impact_vnd"] > 0:
            impact = f" (ước tính cải thiện dòng tiền khoảng {plain_money(lv['impact_vnd'])}/tháng (kịch bản tham khảo))"
        lever_lines.append(f"{i}. {lv['title']}: {lv['description']}{impact}")
    return "\n".join(
        [
            f"Khoá bảo vệ P08 — DO_NOT_BORROW (không nên vay thêm lúc này) cho hồ sơ {token}:",
            f"Biên lãi gộp trừ chi phí vận hành hiện là {margin_pp} điểm % (lãi gộp {pct(t['gross_margin'])} so với chi phí vận hành "
            f"{pct(t['opex_ratio'])}), trong khi nhu cầu vốn bổ sung N ({plain_money(t['need_ceil'])}) lớn hơn chi phí vận hành "
            f"1 tháng ({plain_money(t['opex_monthly'])}). {collateral}",
            "Hệ thống khoá 100% đề xuất sản phẩm tín dụng (0 gói vay) và gợi ý bạn tập trung ngay vào các đòn bẩy phi tín dụng sau:",
            *lever_lines,
            "Bạn nên trao đổi trực tiếp với RM để theo dõi lộ trình cải thiện biên lợi nhuận trước khi cân nhắc tín dụng trở lại.",
        ]
    )


def what_if(g: G) -> str:
    t = g["tools"]["what_if"]
    p, base, sim = t["params"], t["base"], t["simulated"]
    parts = []
    if p["inflow_shift_weeks"] > 0:
        parts.append(f"khách trả chậm thêm {p['inflow_shift_weeks']} tuần")
    if p["extra_cost_vnd"] > 0:
        parts.append(f"phát sinh thêm chi phí {plain_money(p['extra_cost_vnd'])} ở tuần {p['extra_cost_week']}")
    delta = t["delta_need"]
    delta_text = f"tăng thêm {plain_money(delta)}" if delta > 0 else f"giảm {plain_money(-delta)}" if delta < 0 else "không đổi"
    return "\n".join(
        [
            f"[Mô phỏng tham khảo (Simulated — 0-LLM)] Kịch bản: {' và '.join(parts)}.",
            f"- Nhu cầu vốn hiện tại (cơ sở): {plain_money(base['need_ceil'])} ({vnd_full(base['need'])}).",
            f"- Nhu cầu vốn mô phỏng (N'): {plain_money(sim['need_ceil'])} ({vnd_full(sim['need'])}), {delta_text} so với cơ sở.",
            f"- Điểm đáy tiền mặt mô phỏng: {vnd_full(sim['min_balance'])} tại tuần {sim['min_week']} ({_rng(sim['min_week_range'])}).",
            "Kết quả trên là mô phỏng tham khảo (Simulated), không thay đổi dữ liệu dự báo chính thức của hồ sơ.",
        ]
    )


_PILLARS = {
    "bank_flow": lambda x: (
        f"Dòng tiền qua tài khoản ngân hàng: dự kiến thu 26 tuần khoảng {plain_money(x['inflow_26w'])} — "
        + ("Đã có sao kê 12 tháng." if x["ok"] else "Còn thiếu sao kê tài khoản 12 tháng.")
    ),
    "pos_einvoice": lambda x: (
        "Bán hàng qua máy POS và hoá đơn điện tử: "
        + ("Đã có hoá đơn điện tử (ngân hàng tự lấy được)." if x["ok"] else "Chưa ghi nhận hoá đơn điện tử / POS.")
    ),
    "tax_revenue": lambda x: (
        f"Thuế theo doanh thu thực tế: doanh thu 12 tháng khoảng {plain_money(x['revenue_12m'])} — "
        + ("Đã có tờ khai thuế 12 tháng." if x["ok"] else "Còn thiếu tờ khai thuế 12 tháng gần nhất.")
    ),
    "cic_assets": lambda x: (
        f"Thông tin tín dụng (CIC) và tài sản của chủ hộ: CIC nhóm {x['cic_group']}"
        + (f", tài sản bảo đảm khoảng {plain_money(x['collateral_value'])}" if x["collateral_value"] > 0 else "")
        + " — "
        + ("Không có nợ quá hạn." if x["ok"] else "RM sẽ trao đổi thêm về lịch sử tín dụng.")
    ),
}


def hkd_guidance(g: G) -> str:
    t = g["tools"]["hkd_guidance"]
    lines = [
        f"Hướng dẫn dành cho hộ kinh doanh {g['case']['business_token']}: từ 01/01/2026, hộ kinh doanh đóng thuế theo doanh thu thực "
        f"tế, vì vậy ngân hàng đánh giá dựa trên 4 nhóm thông tin (bạn hiện đạt {t['ok_count']}/4 nhóm):"
    ]
    lines += [f"{i}. {_PILLARS[x['key']](x)}" for i, x in enumerate(t["pillars"], start=1)]
    if t["need"] > 0:
        lines.append(f"Dự báo dòng tiền 26 tuần: cần chuẩn bị khoảng {plain_money(t['need_ceil'])}{_due(t)}.")
    else:
        lines.append("Dự báo dòng tiền 26 tuần: tiền của bạn hiện đủ dùng.")
    products = t["released_products"]
    if products is None:
        lines.append(
            "Hoàn thiện các giấy tờ còn thiếu giúp RM đánh giá và gửi gợi ý gói dành riêng cho hộ kinh doanh "
            "(không áp dụng sản phẩm dành cho doanh nghiệp)."
        )
    elif products:
        names = ", ".join(f"{p['name']} ({p['product_id']})" for p in products)
        lines.append(f"Gói tham khảo dành riêng cho hộ kinh doanh đã được RM rà soát: {names}.")
    else:
        lines.append("Hiện chưa có gói vay hộ kinh doanh nào đủ điều kiện ngay; bạn hoàn thiện các nhóm thông tin còn thiếu để RM xem lại.")
    return "\n".join(lines)


def clarifying_questions(g: G) -> str:
    t = g["tools"]["clarifying_questions"]
    token = g["case"]["business_token"]
    ar = t["ar_conflict"]
    if ar:
        head = (
            f"Hồ sơ {token} hiện có chênh lệch dữ liệu công nợ cần làm rõ để cập nhật năng lực vay chính xác: hệ thống đang áp dụng "
            f"khóa bảo thủ theo công nợ đã xác nhận ({plain_money(ar['confirmed'])}) so với tổng công nợ đang mở "
            f"({plain_money(ar['open'])}, trong đó quá hạn {plain_money(ar['overdue'])})."
        )
    elif t["curated"]:
        head = (
            f"Để hoàn thiện đánh giá chính xác hơn cho hồ sơ {token}, hệ thống đề xuất làm rõ tối đa 3 nội dung sau "
            "(nếu chưa trả lời, hệ thống giữ mức dự báo bảo thủ):"
        )
    else:
        head = f"Để RM có đủ bằng chứng khi đánh giá hồ sơ {token}, bạn có thể làm rõ nhanh các điểm sau:"
    lines = [head, *(f"{i}. {q}" for i, q in enumerate(t["questions"][:3], start=1))]
    lines.append("Mọi thông tin bạn cung cấp chỉ dùng để đối chiếu dòng tiền và không mang tính kết luận hay quy kết.")
    return "\n".join(lines)


def _upload_item(x: G) -> str:
    kind = x["kind"]
    if kind == "contract":
        return (
            f"Hợp đồng đã ký {x['document_id']} (giá trị {plain_money(x['value_vnd'])}, chi phí {plain_money(x['cost_vnd'])}, "
            f"thu tiền {format_iso(x['collection_date'])} — trích xuất OCR trong vùng cách ly và RM xác nhận)"
        )
    if kind == "order":
        return f"Hợp đồng / đơn đặt hàng đã ký có ngày giao hàng {format_iso(x['delivery_date'])} và ngày thu {format_iso(x['collection_date'])}"
    if kind == "inventory":
        return "Danh sách hàng tồn kho được kiểm kê/chứng nhận (để nâng từ Tier C lên Tier B)"
    return str(x["title"])


def documents(g: G) -> str:
    t = g["tools"]["documents_checklist"]
    lines = [
        f"Hướng dẫn bộ hồ sơ theo Thông tư 39 cho {g['case']['business_token']} (đã xác minh {t['verified']}/{t['total']} tài liệu):",
        "- Nhóm ngân hàng tự lấy (Tier A — bạn không cần nộp lại khi đã bật quyền chia sẻ): sao kê tài khoản tại ngân hàng, hoá đơn "
        "điện tử, dữ liệu CIC, lịch nợ vay và kế hoạch sử dụng vốn lập sẵn từ dự báo 26 tuần.",
    ]
    items = [_upload_item(x) for x in t["upload_items"]]
    if items:
        lines.append(f"- Nhóm bạn cần chuẩn bị và tải lên (Tier B/C): {'; '.join(items)}.")
    else:
        lines.append(
            "- Nhóm bạn cần tải lên (Tier B/C): hồ sơ cơ bản đã đủ; bạn có thể bổ sung thêm hợp đồng hoặc xác nhận công nợ nếu có đơn hàng mới."
        )
    lines.append("Bạn có thể chụp ảnh bằng điện thoại hoặc tải tệp PDF tại mục Giấy tờ để RM kiểm tra nhanh hơn.")
    return "\n".join(lines)


def non_credit(g: G) -> str:
    t = g["tools"]["non_credit_levers"]
    bullets = []
    for i, lv in enumerate(t["levers"], start=1):
        impact = f" (khoảng {plain_money(lv['impact_vnd'])})" if lv["impact_vnd"] > 0 else ""
        bullets.append(f"{i}. {lv['title']}: {lv['description']}{impact}")
    if not bullets:
        bullets.append("1. Theo dõi lịch thu công nợ định kỳ và giữ mức đệm an toàn 14 ngày chi phí vận hành.")
    return "\n".join(
        [
            f"Các hướng xử lý phi tín dụng dựa trên số liệu thực tế của hồ sơ {g['case']['business_token']}:",
            *bullets,
            "Bạn có thể thử tác động của từng phương án bằng câu hỏi mô phỏng What-If ngay tại đây.",
        ]
    )


def _financing_pre_release(g: G, t: G) -> str:
    token = g["case"]["business_token"]
    if t["need"] > 0:
        need_line = (
            f"Theo dự báo 26 tuần, nhu cầu vốn tham khảo là {plain_money(t['need_ceil'])} (gồm thiếu hụt thực tế "
            f"{plain_money(t['shortfall'])} và đệm an toàn {plain_money(t['safety_buffer'])}){_due(t, with_slack=True)}."
        )
    else:
        need_line = "Theo dự báo 26 tuần, tiền mặt của bạn hiện đủ dùng (N = 0), chưa phát sinh nhu cầu vay mới."
    return "\n".join(
        [
            "Theo quy trình kiểm soát H3 (RM rà soát trước khi gửi khách), tôi chưa thể hiển thị tên hay mã gói vay cụ thể khi chuyên "
            f"viên QHKH (RM) chưa hoàn tất rà soát và phát hành khuyến nghị cho hồ sơ {token}.",
            need_line,
            "Bạn có thể bổ sung giấy tờ còn thiếu ở mục Giấy tờ hoặc xem các giải pháp phi tín dụng trong lúc chờ RM gửi phương án chính thức."
            if t["needs_documents"]
            else "RM sẽ đối chiếu điều kiện, nguồn trả nợ có ngày cụ thể và gửi phương án tham khảo trực tiếp vào cổng khách hàng của bạn.",
        ]
    )


def financing_options(g: G) -> str:
    t = g["tools"]["financing_options"]
    if not t["released"]:
        return _financing_pre_release(g, t)
    vpbank_only = t["scope"] == "vpbank"
    lines = [
        f"Phương án tham khảo RM đã phát hành cho hồ sơ {g['case']['business_token']} "
        f"(phạm vi {'tư vấn VPBank' if vpbank_only else 'thị trường trung lập'}):"
    ]
    if t["need"] <= 0:
        lines.append(
            "Theo dự báo 26 tuần, tiền mặt của bạn hiện đủ dùng (N = 0) nên chưa cần vay thêm; bạn có thể giữ hạn mức sẵn có làm dự "
            "phòng hoặc tối ưu phần tiền dư."
        )
    elif t["plans"] and not t["fallback_ranking"]:
        for i, p in enumerate(t["plans"], start=1):
            repay = f"; nguồn trả nợ dự kiến: {p['repayment']['label']} ({format_iso(p['repayment']['date'])})" if p["repayment"] else ""
            lines.append(
                f"{i}. {p['name']} ({p['product_id']} — {p['lender']}): số tiền tham khảo {plain_money(p['q'])}, "
                f"chi phí chỉ báo {plain_money(p['cost'])}{repay}."
            )
    elif t["plans"]:
        for p in t["plans"]:
            q = plain_money(p["q"]) if p["q"] is not None else "theo thẩm định"
            cost = plain_money(p["cost"]) if p["cost"] is not None else "theo biểu phí"
            lines.append(f"- {p['name']} ({p['product_id']} — {p['lender']}): số tiền tham khảo {q}, chi phí chỉ báo {cost}.")
    else:
        lines.append("Hiện chưa có sản phẩm tín dụng phù hợp trong phạm vi; bạn nên ưu tiên các đòn bẩy phi tín dụng và trao đổi thêm với RM.")
    alt = t["vpbank_alt"]
    if alt and alt["product_id"]:
        delta = f" (chênh {alt['score_delta']:.2f} điểm so với #1)" if alt["score_delta"] is not None else ""
        q = plain_money(alt["q"]) if alt["q"] is not None else "theo hạn mức"
        cost = plain_money(alt["cost"]) if alt["cost"] is not None else "—"
        lines.append(f"Phương án thay thế tại VPBank: {alt['name']} ({alt['product_id']}), số tiền tham khảo {q}, chi phí chỉ báo {cost}{delta}.")
    elif alt and alt["blocked_by"]:
        lines.append(f"Phương án thay thế tại VPBank hiện chưa khả dụng do: {alt['blocked_by']}.")
    lines.append(f"Lưu ý: {ADVISORY_NOTICE_TEXT}.")
    return "\n".join(lines)


def repayment(g: G) -> str:
    t = g["tools"]["repayment_sources"]
    lines = [f"Nguồn trả nợ và khả năng phục hồi dòng tiền của hồ sơ {g['case']['business_token']}:"]
    so = t["sales_order"]
    if so:
        lines.append(
            f"- Hợp đồng/đơn hàng đã ký: giá trị {plain_money(so['value'])}, giao hàng {format_iso(so['delivery_date'])}, "
            f"ngày thu tiền dự kiến {format_iso(so['collection_date'])}."
        )
    if t["confirmed_ar"] > 0:
        lines.append(f"- Công nợ B2B đã được bên mua xác nhận: {plain_money(t['confirmed_ar'])}.")
    if t["export_docs"] > 0:
        lines.append(f"- Bộ chứng từ xuất khẩu: {plain_money(t['export_docs'])}.")
    if t["recovery_week"] is not None:
        lines.append(
            f"- Tuần phục hồi (số dư trở lại trên đệm an toàn {plain_money(t['safety_buffer'])}): tuần {t['recovery_week']} "
            f"({_rng(t['recovery_range'])})."
        )
    else:
        lines.append(
            "- Trong khung 26 tuần, số dư chưa tự phục hồi hoàn toàn về trên mức đệm an toàn; cần kết hợp chứng từ thu tiền có ngày cụ "
            "thể hoặc đòn bẩy phi tín dụng."
        )
    lines.append(f"- Số dư dự kiến cuối tuần 26 B(26): {vnd_full(t['b26'])}.")
    return "\n".join(lines)


def cash_forecast(g: G) -> str:
    t = g["tools"]["cash_forecast"]
    lines = [
        f"Dự báo dòng tiền 26 tuần của hồ sơ {g['case']['business_token']} (tính từ ngày {format_iso(t['asof'])}):",
        f"- Số dư đầu kỳ B(0): {vnd_full(t['b0'])} ({plain_money(t['b0'])}).",
        f"- Số dư thấp nhất min B(k): {vnd_full(t['min_balance'])} vào tuần {t['min_week']} ({_rng(t['min_week_range'])}).",
        f"- Đệm an toàn 14 ngày chi phí vận hành S: {vnd_full(t['safety_buffer'])} ({plain_money(t['safety_buffer'])}).",
    ]
    if t["need"] > 0:
        lines.append(
            f"- Thiếu hụt thực tế F: {vnd_full(t['shortfall'])} ({plain_money(t['shortfall'])}). Tổng nhu cầu vốn cần chuẩn bị N "
            f"(đã gồm đệm S): {plain_money(t['need_ceil'])} (chính xác {vnd_full(t['need'])})."
        )
        if t["first_neg_range"]:
            lines.append(
                f"- Thời điểm bắt đầu căng tiền: tuần {t['first_neg_week']} ({_rng(t['first_neg_range'])}), tổng cộng {t['neg_weeks']} tuần số dư âm."
            )
    else:
        lines.append("- Tin vui: dòng tiền không bị thiếu hụt (N = 0) trong 26 tuần tới.")
    if t["critical_date"]:
        slack = t["slack_days"]
        slack_text = f"còn {slack} ngày" if slack is not None and slack >= 0 else "đã đến hạn"
        lines.append(f"- Hạn thanh toán quan trọng: ngày {format_iso(t['critical_date'])} ({format_day_month(t['critical_date'])}, {slack_text}).")
    if t["recovery_week"] is not None:
        lines.append(f"- Dự kiến phục hồi về trên đệm an toàn tại tuần {t['recovery_week']} ({_rng(t['recovery_range'])}).")
    return "\n".join(lines)


def general(g: G) -> str:
    t = g["tools"]["general_summary"]
    token = g["case"]["business_token"]
    if t["p08"]:
        summary = (
            f"Hồ sơ {token} hiện đang kích hoạt khoá bảo vệ P08 (không nên vay thêm lúc này). Nhu cầu vốn tham khảo "
            f"{plain_money(t['need_ceil'])} — tôi khuyên bạn nên xem ngay các đòn bẩy phi tín dụng."
        )
    elif t["need"] > 0:
        due = f", hạn thanh toán quan trọng ngày {format_iso(t['critical_date'])}" if t["critical_date"] else ""
        summary = (
            f"Hồ sơ {token} dự kiến cần chuẩn bị khoảng {plain_money(t['need_ceil'])}{due}. Hồ sơ hiện đã xác minh "
            f"{t['docs_verified']}/{t['docs_total']} tài liệu."
        )
    else:
        summary = f"Hồ sơ {token} hiện có dòng tiền đủ dùng trong 26 tuần tới (số dư đầu kỳ {plain_money(t['b0'])})."
    return (
        f"{summary}\nBạn có thể hỏi tôi về: dự báo dòng tiền 26 tuần, thử tình huống What-If (khách trả chậm/chi phí phát sinh), giấy "
        "tờ cần tải lên theo Thông tư 39, các đòn bẩy phi tín dụng hoặc phương án từ RM."
    )


RENDERERS: dict[str, Callable[[G], str]] = {
    "consent_blocked": consent_blocked,
    "cross_tenant_blocked": cross_tenant_blocked,
    "do_not_borrow": do_not_borrow,
    "what_if": what_if,
    "hkd_guidance": hkd_guidance,
    "clarifying_questions": clarifying_questions,
    "documents": documents,
    "non_credit": non_credit,
    "financing_options": financing_options,
    "repayment": repayment,
    "cash_forecast": cash_forecast,
    "general": general,
}


def render_chat(g: G) -> str:
    """Render the reply for the grounding payload of one chat turn."""
    if g.get("refusal") == "injection":
        return injection_refusal(g)
    return RENDERERS[g["intent"]](g)
