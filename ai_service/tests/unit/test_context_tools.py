"""Unit: formatting, context loader, what-if parsing and case tools (H3 / scope / P08 enforcement)."""

from __future__ import annotations

import pytest

from app.context.loader import ContextStore
from app.context.models import Consent
from app.errors import AIError
from app.textfmt import fmt_number, format_range, pct, plain_money, vnd_full, vnd_short, week_range
from app.tools import case_tools as tools
from app.tools.what_if import WhatIfParams, parse_what_if


class TestFormatting:
    @pytest.mark.parametrize(
        ("value", "expected"),
        [
            (3_828_243_000, "3,8 tỷ đồng"),
            (3_850_000_000, "3,9 tỷ đồng"),
            (783_665_000, "784 triệu đồng"),
            (4_170_646, "4 triệu đồng"),
            (12_500, "13 nghìn đồng"),
            (0, "0 đồng"),
        ],
    )
    def test_plain_money_matches_intl(self, value: float, expected: str) -> None:
        assert plain_money(value) == expected

    def test_other_formats(self) -> None:
        assert vnd_full(-3_044_578_000) == "-3.044.578.000 ₫"
        assert vnd_full(1234.5) == "1.235 ₫"
        assert vnd_short(130_190_000) == "130,19 triệu"
        assert vnd_short(3_828_243_000) == "3,83 tỷ"
        assert vnd_short(999) == "999 ₫"
        assert pct(0.2698) == "27%"
        assert pct(-0.099, 2) == "-9,9%"
        assert fmt_number(1.25, 1) == "1,3"
        assert fmt_number(-0.0001, 1) == "0"
        assert format_range("2026-12-29", "2027-01-04") == "29/12–04/01"
        assert week_range(4) == "24–30/12"


class TestContextStore:
    def test_fixture_cases(self, contexts: ContextStore) -> None:
        assert contexts.case_ids() == ["SME0001", "SME0007", "SME0009", "SME1091", "SME1307"]
        ctx = contexts.load("sme0001")
        assert ctx.case_id == "SME0001" and ctx.forecast.need == 3_828_243_000 and len(ctx.forecast.weeks) == 26

    def test_load_returns_independent_copies(self, contexts: ContextStore) -> None:
        a = contexts.load("SME0001")
        a.forecast.need = 1
        assert contexts.load("SME0001").forecast.need == 3_828_243_000

    def test_overrides_win_over_inline_and_fixture(self, contexts: ContextStore) -> None:
        inline = contexts.load("SME0001").model_copy(update={"case_state": "RELEASED"})
        revoked = Consent(bank_statements="REVOKED", e_invoices="ACTIVE", cic="ACTIVE")
        ctx = contexts.resolve("SME0001", inline, revoked, "PENDING_RM_REVIEW")
        assert ctx.case_state == "PENDING_RM_REVIEW" and not ctx.consent.active()
        assert contexts.resolve(None, inline).case_state == "RELEASED"

    def test_inline_cannot_override_policy_of_known_case(self, contexts: ContextStore) -> None:
        fixture = contexts.load("SME0007")
        assert fixture.p08.triggered
        forged = fixture.model_copy(
            update={"p08": fixture.p08.model_copy(update={"triggered": False}), "scope": "vpbank", "kind": "hkd", "business_token": "BIZ_FFFF"}
        )
        ctx = contexts.resolve("SME0007", forged)
        assert ctx.p08.triggered and ctx.scope == fixture.scope and ctx.kind == fixture.kind
        assert ctx.business_token == fixture.business_token

    def test_inline_unknown_case_is_used_as_is(self, contexts: ContextStore) -> None:
        inline = contexts.load("SME0001").model_copy(update={"case_id": "SME4242"})
        assert contexts.resolve("SME4242", inline).case_id == "SME4242"

    @pytest.mark.parametrize(
        ("case_id", "inline_id", "status"),
        [("SME0009", "SME0001", 422), ("SME9999", None, 404), ("../etc", None, 422), (None, None, 422)],
    )
    def test_errors(self, contexts: ContextStore, case_id: str | None, inline_id: str | None, status: int) -> None:
        inline = contexts.load(inline_id) if inline_id else None
        with pytest.raises(AIError) as err:
            contexts.resolve(case_id, inline)
        assert err.value.status == status

    def test_financial_values(self, ctx_of) -> None:
        values = ctx_of("SME0001").financial_values()
        assert {3_828_243_000.0, 783_665_000.0, -3_044_578_000.0} <= values
        assert 20.0 not in values


class TestWhatIfParse:
    @pytest.mark.parametrize(
        ("message", "weeks", "extra"),
        [
            ("Nếu khách trả chậm thêm 2 tuần thì sao?", 2, 0),
            ("Nếu khách trả chậm thêm 40 tuần", 12, 0),
            ("Giả sử phát sinh thêm 200 triệu chi phí", 0, 200_000_000),
            ("Mô phỏng chậm 3 tuần và chi phí 1,5 tỷ", 3, 1_500_000_000),
            ("Phát sinh 50tr", 0, 50_000_000),
            ("Phát sinh 2 ty", 0, 2_000_000_000),
            ("Giả sử lùi hạn thu tiền thì sao?", 2, 0),
        ],
    )
    def test_parse(self, message: str, weeks: int, extra: int) -> None:
        assert parse_what_if(message) == WhatIfParams(weeks, extra)


class TestCaseTools:
    def test_h3_no_products_before_release(self, ctx_of) -> None:
        ctx = ctx_of("SME0001", case_state="PENDING_RM_REVIEW")
        result = tools.financing_options(ctx)
        assert result["released"] is False and "plans" not in result
        assert tools.visible_product_ids(ctx) == set()
        assert "P-" not in str(result)

    def test_released_market_scope_plans_and_vpbank_alt(self, ctx_of) -> None:
        result = tools.financing_options(ctx_of("SME0001", case_state="RELEASED"))
        assert [p["product_id"] for p in result["plans"]] == ["P-EXIST", "P-BIDV-PO"]
        assert result["vpbank_alt"]["product_id"] == "P-VPB-REV"

    def test_vpbank_scope_never_sees_market_products(self, ctx_of) -> None:
        ctx = ctx_of("SME1091", case_state="RELEASED")
        visible = tools.visible_product_ids(ctx)
        assert visible and all(pid.startswith("P-VPB") for pid in visible)
        assert all(p["product_id"].startswith("P-VPB") for p in tools.financing_options(ctx)["plans"])

    def test_hkd_never_sees_enterprise_products(self, ctx_of) -> None:
        ctx = ctx_of("SME1307", case_state="RELEASED")
        enterprise = {o.product_id for o in ctx.options if o.segment == "doanh_nghiep"}
        assert enterprise and not (enterprise & tools.visible_product_ids(ctx))

    def test_p08_locks_everything(self, ctx_of) -> None:
        ctx = ctx_of("SME0007", case_state="RELEASED")
        assert tools.visible_product_ids(ctx) == set()
        assert tools.rm_options(ctx)["locked"] is True
        levers = tools.non_credit_levers(ctx)
        assert levers["p08"] and len(levers["levers"]) >= 3

    def test_p08_pads_levers_to_three(self, ctx_of) -> None:
        ctx = ctx_of("SME0007")
        ctx.non_credit_levers = ctx.non_credit_levers[:1]
        assert len(tools.non_credit_levers(ctx)["levers"]) == 3

    def test_clarifying_questions_generic_and_capped(self, ctx_of) -> None:
        curated = tools.clarifying_questions(ctx_of("SME1091"))
        assert curated["curated"] and len(curated["questions"]) == 3 and curated["ar_conflict"]["confirmed"] == 5_519_000_000
        generic = tools.clarifying_questions(ctx_of("SME0001"))
        assert not generic["curated"] and generic["questions"][0].startswith("Hợp đồng/đơn hàng trị giá 6,6 tỷ đồng")
        bare = ctx_of("SME0001")
        bare.profile.sales_order = None
        assert "khoản chi lớn đột xuất" in tools.clarifying_questions(bare)["questions"][0]

    def test_fact_ids_are_valid(self, ctx_of) -> None:
        ctx = ctx_of("SME0009", case_state="RELEASED")
        for fn in (
            tools.cash_forecast,
            tools.financing_options,
            tools.documents_checklist,
            tools.repayment_sources,
            tools.general_summary,
            tools.hkd_guidance,
        ):
            assert set(fn(ctx)["fact_ids"]) <= set(ctx.facts)

    def test_fallback_ranking_when_no_headline(self, ctx_of) -> None:
        ctx = ctx_of("SME0001", case_state="RELEASED")
        ctx.headline = None
        result = tools.financing_options(ctx)
        assert result["fallback_ranking"] and 1 <= len(result["plans"]) <= 2

    def test_cash_drivers(self, ctx_of) -> None:
        d = tools.cash_drivers(ctx_of("SME0001"))
        assert d["first_neg_week"] == 3 and d["peak_week"] <= 4 and d["peak_net_outflow"] > 0
