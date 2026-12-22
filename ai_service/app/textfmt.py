"""Vietnamese number, money and date formatting, matching the TypeScript engine (Intl vi-VN).

`Intl.NumberFormat` rounds the shortest decimal representation half away from zero, so the helpers
round `Decimal(repr(x))` with ROUND_HALF_UP to produce byte-identical strings.
"""

from __future__ import annotations

import math
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal

ASOF = "2026-12-03"


def js_round(x: float) -> int:
    """JavaScript `Math.round` (half up towards +infinity)."""
    return math.floor(x + 0.5)


def fmt_number(x: float, max_frac: int = 0) -> str:
    """vi-VN grouping: `.` thousands, `,` decimals, trailing fractional zeros dropped."""
    q = Decimal(repr(float(x))).quantize(Decimal(1).scaleb(-max_frac), rounding=ROUND_HALF_UP)
    sign = "-" if q < 0 else ""
    digits = f"{abs(q):f}"
    whole, _, frac = digits.partition(".")
    frac = frac.rstrip("0")
    groups = f"{int(whole):,}".replace(",", ".")
    if sign and groups == "0" and not frac:
        sign = ""
    return f"{sign}{groups}{',' + frac if frac else ''}"


def vnd_full(n: float) -> str:
    """`3.828.243.000 ₫`"""
    return f"{fmt_number(js_round(n))} ₫"


def plain_money(n: float) -> str:
    """Money for sentences: `3,8 tỷ đồng`, `784 triệu đồng`."""
    a = abs(n)
    if a >= 1e9:
        return f"{fmt_number(n / 1e9, 1)} tỷ đồng"
    if a >= 1e6:
        return f"{fmt_number(n / 1e6)} triệu đồng"
    if a >= 1e3:
        return f"{fmt_number(n / 1e3)} nghìn đồng"
    return f"{fmt_number(n)} đồng"


def vnd_short(n: float) -> str:
    """`3,83 tỷ`, `130,19 triệu` (engine `vndShort`)."""
    a = abs(n)
    if a >= 1e9:
        return f"{fmt_number(n / 1e9, 2)} tỷ"
    if a >= 1e6:
        return f"{fmt_number(n / 1e6, 2)} triệu"
    return f"{fmt_number(n)} ₫"


def pct(ratio: float, digits: int = 1) -> str:
    return f"{fmt_number(ratio * 100, digits)}%"


def format_iso(iso: str) -> str:
    """`2026-12-23` -> `23/12/2026`."""
    y, m, d = iso.split("-")
    return f"{d}/{m}/{y}"


def format_day_month(iso: str) -> str:
    _, m, d = iso.split("-")
    return f"{d}/{m}"


def format_range(start_iso: str, end_iso: str) -> str:
    """`17–23/12` or `29/12–04/01`."""
    _, m1, d1 = start_iso.split("-")
    _, m2, d2 = end_iso.split("-")
    return f"{d1}–{d2}/{m2}" if m1 == m2 else f"{d1}/{m1}–{d2}/{m2}"


def add_days(iso: str, n: int) -> str:
    return (date.fromisoformat(iso) + timedelta(days=n)).isoformat()


def week_start(k: int, asof: str = ASOF) -> str:
    return add_days(asof, (k - 1) * 7)


def week_end(k: int, asof: str = ASOF) -> str:
    return add_days(asof, (k - 1) * 7 + 6)


def week_range(k: int, asof: str = ASOF) -> str:
    return format_range(week_start(k, asof), week_end(k, asof))
