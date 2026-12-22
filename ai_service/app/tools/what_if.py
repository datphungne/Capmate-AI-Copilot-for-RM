"""FR-15 parametric What-If (0 LLM), reproducing `whatIf` of src/engine/analyze.ts on the exported weekly series.

B(0) = opening cash, B(k) = B(k-1) + inflow(k - shift) - outflow(k) + ΔB(k), each B(k) rounded like `Math.round`.
N = max(0, S - min B), F = max(0, -min B); S is unchanged (same buffer days).
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from app.context.models import CaseContext
from app.guardrails.jsregex import js
from app.textfmt import js_round

WEEKS = 26
MAX_SHIFT_WEEKS = 12
EXTRA_COST_WEEK = 2

_WEEKS_RE = js(r"(\d+)\s*tuần")
_COST_RE = js(r"(\d+(?:[.,]\d+)?)\s*(tỷ|ty|triệu|trieu|tr(?![a-zA-ZÀ-ỹ]))")


@dataclass(frozen=True)
class WhatIfParams:
    inflow_shift_weeks: int
    extra_cost_vnd: int


def parse_what_if(message: str) -> WhatIfParams:
    """Port of `parseWhatIfParams`: weeks of buyer delay (0..12) and an extra cost in tỷ / triệu (default 2 weeks)."""
    weeks = 0
    m = _WEEKS_RE.search(message)
    if m:
        weeks = min(MAX_SHIFT_WEEKS, int(m.group(1)))
    extra = 0
    c = _COST_RE.search(message)
    if c:
        raw = float(c.group(1).replace(",", "."))
        unit = c.group(2).lower()
        if raw > 0:
            extra = js_round(raw * 1e9) if unit.startswith("tỷ") or unit == "ty" else js_round(raw * 1e6)
    if weeks == 0 and extra == 0:
        weeks = 2
    return WhatIfParams(weeks, extra)


@dataclass(frozen=True)
class Simulation:
    balances: list[int]
    min_balance: int
    min_week: int
    need: int
    need_ceil: int
    shortfall: int


def simulate(ctx: CaseContext, params: WhatIfParams) -> Simulation:
    f = ctx.forecast
    inflows = [w.inflow for w in f.weeks]
    outflows = [w.outflow for w in f.weeks]
    shift = js_round(params.inflow_shift_weeks)
    shifted = [inflows[k - shift] if 0 <= k - shift < WEEKS else 0.0 for k in range(WEEKS)]
    deltas = [0.0] * (WEEKS + 1)
    if params.extra_cost_vnd > 0:
        deltas[EXTRA_COST_WEEK] -= params.extra_cost_vnd
    b = float(f.b0)
    balances: list[int] = []
    for k in range(1, WEEKS + 1):
        b += shifted[k - 1] - outflows[k - 1] + deltas[k]
        balances.append(js_round(b))
    min_balance = min(balances)
    min_week = balances.index(min_balance) + 1
    need = max(0, int(f.safety_buffer) - min_balance)
    return Simulation(
        balances=balances,
        min_balance=min_balance,
        min_week=min_week,
        need=need,
        need_ceil=math.ceil(need / 1_000_000) * 1_000_000,
        shortfall=max(0, -min_balance),
    )
