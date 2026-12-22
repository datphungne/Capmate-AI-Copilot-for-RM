"""Contract field extraction from OCR lines (regex, accent-insensitive) with per-field confidence."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from datetime import date

from app.providers.base import OCRLine
from app.textfmt import fmt_number

FIELD_LABELS: dict[str, str] = {
    "contract_number": "Số hợp đồng",
    "counterparty": "Bên mua",
    "value_vnd": "Giá trị hợp đồng",
    "cost_vnd": "Chi phí thực hiện",
    "signed_date": "Ngày ký",
    "delivery_date": "Ngày giao hàng",
    "collection_date": "Ngày thu tiền",
}
_SEP = r"\s*[:.\-]?\s*"
_MONEY = r"(\d{1,3}(?:[.,\s]\d{3})+|\d{4,})\s*(?:VND|VNĐ|dong|d|₫)?"
_DATE = r"(\d{1,2}[/.-]\d{1,2}[/.-]\d{4})"
PATTERNS: dict[str, re.Pattern[str]] = {
    "contract_number": re.compile(r"(?:so hop dong|hop dong so|so hd|contract no)" + _SEP + r"([A-Z0-9][A-Z0-9/_-]{3,})", re.IGNORECASE),
    "counterparty": re.compile(r"(?:ben mua|khach hang|buyer)" + _SEP + r"(.{3,80}?)\s*$", re.IGNORECASE),
    "value_vnd": re.compile(r"(?:gia tri hop dong|tong gia tri|contract value)" + _SEP + _MONEY, re.IGNORECASE),
    "cost_vnd": re.compile(r"(?:chi phi thuc hien|chi phi|cost)" + _SEP + _MONEY, re.IGNORECASE),
    "signed_date": re.compile(r"(?:ngay ky|signed)" + _SEP + _DATE, re.IGNORECASE),
    "delivery_date": re.compile(r"(?:ngay giao hang|delivery)" + _SEP + _DATE, re.IGNORECASE),
    "collection_date": re.compile(r"(?:ngay thu tien|han thanh toan|collection)" + _SEP + _DATE, re.IGNORECASE),
}


@dataclass(frozen=True)
class ExtractedField:
    key: str
    label: str
    value: int | str
    display: str
    raw: str
    confidence: float
    source: str = "ocr_regex"


def strip_accents(text: str) -> str:
    """Remove Vietnamese diacritics one character at a time, so match spans map back to the original text."""
    out = []
    for ch in text:
        if ch in "đĐ":
            out.append("d" if ch == "đ" else "D")
        else:
            out.append(unicodedata.normalize("NFD", ch)[0])
    return "".join(out)


def parse_money(raw: str) -> int:
    return int(re.sub(r"[^\d]", "", raw))


def parse_date(raw: str) -> str:
    d, m, y = (int(x) for x in re.split(r"[/.-]", raw))
    return date(y, m, d).isoformat()


def normalise(key: str, raw: str) -> tuple[int | str, str]:
    """(typed value, display string) of a raw field token; raises ValueError when it does not parse."""
    if key.endswith("_vnd"):
        value = parse_money(raw)
        return value, f"{fmt_number(value)} ₫"
    if key.endswith("_date"):
        iso = parse_date(raw)
        y, m, d = iso.split("-")
        return iso, f"{d}/{m}/{y}"
    cleaned = raw.strip().strip(".,;")
    if not cleaned:
        raise ValueError("empty field")
    return cleaned, cleaned


def extract_fields(lines: list[OCRLine]) -> dict[str, ExtractedField]:
    found: dict[str, ExtractedField] = {}
    for line in lines:
        folded = strip_accents(line.text)
        for key, pattern in PATTERNS.items():
            if key in found:
                continue
            m = pattern.search(folded)
            if not m:
                continue
            raw = line.text[m.start(1) : m.end(1)].strip()
            try:
                value, display = normalise(key, raw)
            except ValueError:
                continue
            found[key] = ExtractedField(key, FIELD_LABELS[key], value, display, raw, round(line.confidence, 3))
    return found
