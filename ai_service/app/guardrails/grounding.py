"""NFR-01 grounding: money/percentage figures and fact-id citations must come from the grounding payload.

Only money amounts (đồng, nghìn, triệu, tỷ, VND, ₫, digit groups of 6+ digits) and percentages are checked
(design 3b item 4). Week counts, regulation numbers, dates and list numbering are never figures.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from typing import Any

_UNITS = {"nghìn": 1e3, "ngàn": 1e3, "triệu": 1e6, "tỷ": 1e9}
_NUM_START = r"(?<![\d.,/:-])"

_SHORT = re.compile(_NUM_START + r"(-?\d{1,3}(?:\.\d{3})*(?:,\d+)?)\s*(nghìn|ngàn|triệu|tỷ)(?![^\W\d_])", re.IGNORECASE)
_FULL = re.compile(_NUM_START + r"(-?(?:\d{1,3}(?:\.\d{3})+|\d{6,}))(?![\d/]|[.,]\d)(?:\s*(?:₫|VND|đồng))?", re.IGNORECASE)
_SMALL = re.compile(_NUM_START + r"(-?\d+(?:,\d+)?)\s*(₫|VND|đồng)", re.IGNORECASE)
_PERCENT = re.compile(_NUM_START + r"(-?\d+(?:[.,]\d+)?)\s*(%|điểm\s*%|điểm phần trăm)", re.IGNORECASE)
_CITATION = re.compile(r"\[(F-[A-Za-z0-9_.-]+)\]")

# "khoá 100% đề xuất", "0%" are structural, not financial values.
_STRUCTURAL_PERCENTS = (0.0, 100.0)


@dataclass(frozen=True)
class Figure:
    raw: str
    kind: str  # "money" | "percent"
    value: float
    tolerance: float


def _decimals(num: str) -> int:
    return len(num.split(",", 1)[1]) if "," in num else 0


def _parse_vi(num: str) -> float:
    return float(num.replace(".", "").replace(",", "."))


def extract_figures(text: str) -> list[Figure]:
    """Every money / percentage figure in `text`, each span counted once."""
    figures: list[Figure] = []
    taken: list[tuple[int, int]] = []

    def free(span: tuple[int, int]) -> bool:
        return all(span[1] <= a or span[0] >= b for a, b in taken)

    for m in _SHORT.finditer(text):
        num, unit = m.group(1), _UNITS[m.group(2).lower()]
        figures.append(Figure(m.group(0), "money", _parse_vi(num) * unit, 0.5 * 10 ** -_decimals(num) * unit + 1))
        taken.append(m.span())
    for m in _PERCENT.finditer(text):
        if free(m.span()):
            num = m.group(1)
            decimals = len(re.split(r"[.,]", num, maxsplit=1)[1]) if re.search(r"[.,]", num) else 0
            figures.append(Figure(m.group(0), "percent", float(num.replace(",", ".")), 0.5 * 10**-decimals + 1e-9))
            taken.append(m.span())
    for m in _FULL.finditer(text):
        if free(m.span()):
            figures.append(Figure(m.group(0), "money", _parse_vi(m.group(1)), 1.0))
            taken.append(m.span())
    for m in _SMALL.finditer(text):
        if free(m.span()):
            num = m.group(1)
            figures.append(Figure(m.group(0), "money", _parse_vi(num), 0.5 * 10 ** -_decimals(num) + 1))
            taken.append(m.span())
    return figures


def collect_allowed_values(payload: Any, out: set[float] | None = None) -> set[float]:
    """Numbers in a trusted payload: numeric leaves plus figures written inside engine-generated strings."""
    values = out if out is not None else set()
    if isinstance(payload, bool) or payload is None:
        return values
    if isinstance(payload, int | float):
        values.add(float(payload))
    elif isinstance(payload, str):
        values.update(f.value for f in extract_figures(payload))
    elif isinstance(payload, Mapping):
        for v in payload.values():
            collect_allowed_values(v, values)
    elif isinstance(payload, Iterable):
        for v in payload:
            collect_allowed_values(v, values)
    return values


def _matches(fig: Figure, allowed: set[float]) -> bool:
    target = abs(fig.value)
    if fig.kind == "percent":
        if any(abs(target - s) <= fig.tolerance for s in _STRUCTURAL_PERCENTS):
            return True
        return any(abs(target - abs(v) * 100) <= fig.tolerance or abs(target - abs(v)) <= fig.tolerance for v in allowed)
    if target == 0:
        return True
    return any(abs(target - abs(v)) <= fig.tolerance for v in allowed)


def ungrounded_figures(text: str, allowed: set[float]) -> list[Figure]:
    """Figures in `text` that match no allowed value (empty list = grounded)."""
    return [f for f in extract_figures(text) if not _matches(f, allowed)]


def financial_leaks(text: str, context_values: set[float]) -> list[Figure]:
    """H1 check: figures in `text` that disclose a financial value of the case (non-zero)."""
    return [f for f in extract_figures(text) if f.value != 0 and _matches(f, context_values)]


def cited_fact_ids(text: str) -> list[str]:
    out: list[str] = []
    for fid in _CITATION.findall(text):
        if fid not in out:
            out.append(fid)
    return out


def strip_invalid_citations(text: str, valid: Iterable[str]) -> tuple[str, list[str]]:
    """Remove `[F-...]` citations that are not in `valid`; returns (text, removed ids)."""
    allowed = set(valid)
    removed: list[str] = []

    def repl(m: re.Match[str]) -> str:
        if m.group(1) in allowed:
            return m.group(0)
        removed.append(m.group(1))
        return ""

    cleaned = _CITATION.sub(repl, text)
    return (re.sub(r"[ \t]+([.,;:])", r"\1", cleaned) if removed else cleaned), removed
