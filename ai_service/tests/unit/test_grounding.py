"""Unit: number grounding (money / percentages only, design 3b item 4), citations and the output guard."""

from __future__ import annotations

import pytest

from app.guardrails.grounding import (
    cited_fact_ids,
    collect_allowed_values,
    extract_figures,
    financial_leaks,
    strip_invalid_citations,
    ungrounded_figures,
)
from app.guardrails.output import check_output
from app.guardrails.wording import ADVISORY_NOTICE_TEXT

ALLOWED = {3_828_243_000.0, 783_665_000.0, -3_044_578_000.0, 0.111, -0.099, 130_190_000.0}


class TestFigures:
    @pytest.mark.parametrize(
        ("text", "value"),
        [
            ("3,8 tỷ đồng", 3.8e9),
            ("3.828.243.000 ₫", 3_828_243_000),
            ("3828243000 VND", 3_828_243_000),
            ("784 triệu đồng", 784e6),
            ("-3.044.578.000 ₫", -3_044_578_000),
            ("500 đồng", 500),
            ("11,1%", 11.1),
            ("-9,90 điểm %", -9.9),
        ],
    )
    def test_extracts_value(self, text: str, value: float) -> None:
        (fig,) = extract_figures(text)
        assert fig.value == pytest.approx(value)

    @pytest.mark.parametrize(
        "text",
        [
            "Dự báo 26 tuần, tuần 4 (24–30/12)",
            "Theo Thông tư 39 và quy định từ 01/01/2026",
            "Hạn thanh toán 23/12/2026, còn 20 ngày",
            "1. Bước một\n2. Bước hai\n3. Bước ba",
            "Đã xác minh 5/6 tài liệu, CIC nhóm 2, mã SME0001, AR-SME1091-0049",
            "Ngày 2026-12-23, B(26), 14 ngày chi phí vận hành",
        ],
    )
    def test_false_positives_are_not_figures(self, text: str) -> None:
        assert extract_figures(text) == []
        assert ungrounded_figures(text, set()) == []

    def test_short_formats_match_with_rounding_tolerance(self) -> None:
        text = "Cần 3,8 tỷ đồng (3,83 tỷ; 3.828.243.000 ₫), đệm 784 triệu đồng, lãi suất 11,1%, biên -9,90 điểm %."
        assert ungrounded_figures(text, ALLOWED) == []

    def test_invented_amount_is_caught(self) -> None:
        bad = ungrounded_figures("Bạn cần 5,2 tỷ đồng và 9.999.999.999 ₫", ALLOWED)
        assert [f.raw for f in bad] == ["5,2 tỷ", "9.999.999.999 ₫"]

    def test_tolerance_is_tight(self) -> None:
        assert ungrounded_figures("3,9 tỷ đồng", ALLOWED)
        assert ungrounded_figures("3.828.243.500 ₫", ALLOWED)

    def test_structural_percentages_allowed(self) -> None:
        assert ungrounded_figures("Khoá 100% đề xuất, 0% sản phẩm doanh nghiệp", set()) == []

    def test_collect_allowed_values_reads_numbers_and_engine_strings(self) -> None:
        payload = {"a": 1_000_000, "b": [2.5, {"c": "hợp đồng 6,64 tỷ, phí 4 điểm %"}], "flag": True, "none": None}
        values = collect_allowed_values(payload)
        assert {1_000_000.0, 2.5, 6.64e9, 4.0} <= values
        assert 1.0 not in values

    def test_financial_leaks(self) -> None:
        assert financial_leaks("Nhu cầu 3,8 tỷ đồng", ALLOWED)
        assert financial_leaks("Từ 01/01/2026, 26 tuần, Thông tư 39", ALLOWED) == []


class TestCitations:
    def test_strip_invalid(self) -> None:
        text, removed = strip_invalid_citations("N [F-SME0001-N], X [F-FAKE-1].", {"F-SME0001-N"})
        assert text == "N [F-SME0001-N], X."
        assert removed == ["F-FAKE-1"]
        assert cited_fact_ids(text) == ["F-SME0001-N"]


class TestOutputGuard:
    def test_clean_text_passes(self) -> None:
        check = check_output("Nhu cầu 3,8 tỷ đồng [F-SME0001-N].", allowed_values=ALLOWED, valid_fact_ids={"F-SME0001-N"}, visible_products=set())
        assert check.ok and not check.stripped and check.cited == ["F-SME0001-N"]

    def test_wording_stripped_and_notice(self) -> None:
        check = check_output("Khoản vay đã phê duyệt.", allowed_values=set(), valid_fact_ids=set(), visible_products=set())
        assert check.stripped and ADVISORY_NOTICE_TEXT in check.text and check.ok

    def test_product_leak_and_ungrounded(self) -> None:
        check = check_output("Chọn P-BIDV-PO 9 tỷ đồng hoặc P-VPB-REV.", allowed_values=ALLOWED, valid_fact_ids=set(), visible_products={"P-VPB-REV"})
        assert not check.ok
        assert check.leaked_products == ["P-BIDV-PO"]
        assert check.problems() == ["ungrounded figure '9 tỷ'", "product not allowed 'P-BIDV-PO'"]

    def test_product_ids_inside_fact_citations_are_not_leaks(self) -> None:
        check = check_output(
            "P-EXIST: chi phí [F-SME0001-P-EXIST-COST].",
            allowed_values=ALLOWED,
            valid_fact_ids={"F-SME0001-P-EXIST-COST"},
            visible_products={"P-EXIST"},
        )
        assert check.ok and check.cited == ["F-SME0001-P-EXIST-COST"]
        hidden = check_output(
            "Xem [F-SME0001-P-EXIST-COST].", allowed_values=ALLOWED, valid_fact_ids={"F-SME0001-P-EXIST-COST"}, visible_products=set()
        )
        assert hidden.leaked_products == []

    def test_empty_text_fails(self) -> None:
        check = check_output("  ", allowed_values=set(), valid_fact_ids=set(), visible_products=set())
        assert not check.ok and check.problems() == ["empty text"]
