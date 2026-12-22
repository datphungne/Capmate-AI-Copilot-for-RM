"""NFR-02 PII masking, same patterns and order as `maskPiiText` in src/engine/customerChat.ts."""

from __future__ import annotations

from collections import Counter

from app.guardrails.jsregex import js

PII_TOKEN = "[ĐÃ_CHE_PII]"

PII_PATTERNS = (
    ("email", js(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", ignore_case=False)),
    ("phone_intl", js(r"(?:\+84|(?<!\d)84)(?:[\s.-]?\d){8,10}\b", ignore_case=False)),
    ("phone", js(r"(?<!\d)0(?:[\s.-]?\d){8,10}\b", ignore_case=False)),
    ("id_number", js(r"(?<!\d)\d{9,16}(?:-\d{3})?(?!\d)", ignore_case=False)),
)


def mask_pii(text: str) -> str:
    """Mask emails, Vietnamese phone numbers (+84 / 0...) and 9-16 digit tax/ID/account numbers."""
    out = text
    for _, pattern in PII_PATTERNS:
        out = pattern.sub(PII_TOKEN, out)
    return out


def pii_findings(text: str) -> dict[str, int]:
    """Count of PII matches per kind, applied in masking order (each match is masked before the next kind)."""
    counts: Counter[str] = Counter()
    out = text
    for kind, pattern in PII_PATTERNS:
        out, n = pattern.subn(PII_TOKEN, out)
        if n:
            counts[kind] += n
    return dict(counts)
