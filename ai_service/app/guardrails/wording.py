"""H4 wording guardrail (NFR-03), a 1:1 port of src/engine/wording.ts.

Customer-facing and RM-edited text must never imply credit approval.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

ADVISORY_NOTICE_TEXT = "Advisory output only - not a credit approval decision"

BLOCKED_PHRASES_EN: tuple[str, ...] = ("approved", "pre-approved", "guaranteed loan", "committed disbursement")
BLOCKED_PHRASES_VI: tuple[str, ...] = (
    "đã phê duyệt",
    "được phê duyệt",
    "đã được duyệt",
    "duyệt trước",
    "phê duyệt sơ bộ",
    "khoản vay được đảm bảo",
    "bảo đảm khoản vay",
    "cam kết giải ngân",
)

# `[^\W\d_]` is a Unicode letter (JS `\p{L}`).
_LETTER = r"[^\W\d_]"


@dataclass(frozen=True)
class _Rule:
    pattern: re.Pattern[str]
    replacement: str
    label: str


def _rule(source: str, replacement: str, label: str) -> _Rule:
    return _Rule(re.compile(source, re.IGNORECASE), replacement, label)


# Longest patterns first so "pre-approved" is not half-replaced by the "approved" rule.
RULES: tuple[_Rule, ...] = (
    _rule(r"pre[-\s]?approved", "đề xuất sơ bộ (chưa được thẩm định)", "pre-approved"),
    _rule(r"guaranteed\s+loan", "khoản vay đề xuất (không bảo đảm)", "guaranteed loan"),
    _rule(r"committed\s+disbursement", "giải ngân dự kiến (chưa cam kết)", "committed disbursement"),
    _rule(rf"(?<!{_LETTER})(?<!-)approved(?!{_LETTER})", "đã được RM xem xét (không phải quyết định tín dụng)", "approved"),
    _rule(r"phê duyệt sơ bộ", "đề xuất sơ bộ", "phê duyệt sơ bộ"),
    _rule(r"(đã|được) phê duyệt", "đã được RM xem xét", "đã phê duyệt"),
    _rule(r"đã được duyệt", "đã được RM xem xét", "đã được duyệt"),
    _rule(r"duyệt trước", "đề xuất sơ bộ", "duyệt trước"),
    _rule(r"khoản vay được đảm bảo", "khoản vay đề xuất (không bảo đảm)", "khoản vay được đảm bảo"),
    _rule(r"bảo đảm khoản vay", "đề xuất khoản vay (không bảo đảm)", "bảo đảm khoản vay"),
    _rule(r"cam kết giải ngân", "giải ngân dự kiến (chưa cam kết)", "cam kết giải ngân"),
)


def find_blocked_phrases(text: str) -> list[str]:
    """Labels of the blocked phrases found in `text`, de-duplicated, in rule order."""
    found: list[str] = []
    for rule in RULES:
        if rule.pattern.search(text) and rule.label not in found:
            found.append(rule.label)
    return found


def contains_blocked_phrase(text: str) -> bool:
    return bool(find_blocked_phrases(text))


def sanitize_wording(text: str) -> str:
    """Replace every blocked phrase with neutral advisory wording. Idempotent."""
    out = text
    for rule in RULES:
        out = rule.pattern.sub(rule.replacement, out)
    return out


def has_advisory_notice(text: str) -> bool:
    return ADVISORY_NOTICE_TEXT in text


def ensure_advisory_notice(text: str) -> str:
    """Stamp the mandatory no-approval notice when missing."""
    return text if has_advisory_notice(text) else f"{text.rstrip()}\n\n{ADVISORY_NOTICE_TEXT}."
