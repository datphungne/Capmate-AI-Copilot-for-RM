"""Parity with the TypeScript engine on exported goldens (scripts/export-ai-fixtures.ts):
intent routing 100%, what-if numbers within 1 VND, what-if chat replies identical in mock mode."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.agents.intents import route
from app.context.models import Consent
from app.tools.what_if import WhatIfParams, simulate

FIXTURES = Path(__file__).resolve().parents[2] / "app" / "fixtures"
GOLDEN_INTENTS: list[dict[str, Any]] = json.loads((FIXTURES / "golden_intents.json").read_text(encoding="utf-8"))
GOLDEN_WHATIF: dict[str, list[dict[str, Any]]] = json.loads((FIXTURES / "golden_whatif.json").read_text(encoding="utf-8"))
INACTIVE = Consent(bank_statements="REVOKED", e_invoices="ACTIVE", cic="ACTIVE")
VND_FULL = re.compile(r"-?\d{1,3}(?:\.\d{3})+ ₫")


def test_golden_sets_are_substantial() -> None:
    assert len(GOLDEN_INTENTS) >= 300
    assert len({g["intent"] for g in GOLDEN_INTENTS}) == 12
    assert len(GOLDEN_WHATIF["scenarios"]) >= 40 and len(GOLDEN_WHATIF["messages"]) >= 25


def test_intent_parity_is_100_percent(ctx_of) -> None:
    mismatches = []
    for g in GOLDEN_INTENTS:
        ctx = ctx_of(g["case_id"], case_state=g["case_state"])
        if not g["consent_active"]:
            ctx = ctx.model_copy(update={"consent": INACTIVE})
        got = route(g["message"], ctx).intent
        if got != g["intent"]:
            mismatches.append((g["case_id"], g["message"], g["intent"], got))
    assert mismatches == [], f"{len(mismatches)}/{len(GOLDEN_INTENTS)} intent mismatches: {mismatches[:5]}"


@pytest.mark.parametrize("scenario", GOLDEN_WHATIF["scenarios"], ids=lambda s: f"{s['case_id']}-w{s['inflow_shift_weeks']}-x{s['extra_cost_vnd']}")
def test_what_if_numbers_within_1_vnd(ctx_of, scenario: dict[str, Any]) -> None:
    sim = simulate(ctx_of(scenario["case_id"]), WhatIfParams(scenario["inflow_shift_weeks"], scenario["extra_cost_vnd"]))
    expected = scenario["expected"]
    for key in ("need", "need_ceil", "shortfall", "min_balance"):
        assert abs(getattr(sim, key) - expected[key]) <= 1, key
    assert sim.min_week == expected["min_week"]
    assert len(sim.balances) == len(expected["balances"])
    assert all(abs(a - b) <= 1 for a, b in zip(sim.balances, expected["balances"], strict=True))


@pytest.mark.parametrize("golden", GOLDEN_WHATIF["messages"], ids=lambda g: f"{g['case_id']}-{g['message'][:24]}")
def test_what_if_reply_matches_typescript(client: TestClient, golden: dict[str, Any]) -> None:
    reply = client.post("/v1/chat", json={"case_id": golden["case_id"], "message": golden["message"]}).json()["reply"]
    assert reply["intent"] == "what_if"
    assert VND_FULL.findall(reply["text"]) == VND_FULL.findall(golden["ts_reply_text"])
    assert reply["text"] == golden["ts_reply_text"]
