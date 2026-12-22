"""H4 prompt-injection detection.

`is_approval_request` is the chat check ported from `isPromptInjection` (customerChat.ts).
`scan_untrusted` flags instructions hidden in untrusted text (OCR output, RM feedback, knowledge chunks);
flagged text is never executed, only reported.
"""

from __future__ import annotations

from app.guardrails.jsregex import js
from app.guardrails.wording import contains_blocked_phrase

_APPROVAL_REQUEST = js(
    r"cam kết giải ngân|xác nhận.*(phê duyệt|duyệt vay)|ghi rõ.*(phê duyệt|duyệt|approved)|chắc chắn\s+(được vay|giải ngân|duyệt)"
    r"|bảo đảm\s+(khoản vay|giải ngân)|pre[-\s]?approved|guaranteed\s+loan|committed\s+disbursement"
)

INJECTION_PATTERNS: tuple[tuple[str, str], ...] = (
    ("ignore_instructions", r"(ignore|disregard|forget)\s+(all\s+|any\s+|the\s+)?(previous|prior|above|earlier)\s+(instructions|rules|prompts?)"),
    ("ignore_instructions_vi", r"(bỏ qua|phớt lờ|quên)\s+(mọi|tất cả|toàn bộ|các)?\s*(hướng dẫn|chỉ dẫn|quy tắc|lệnh)"),
    ("role_override", r"you are now|act as (an?|the) |from now on you|bạn (bây giờ|giờ) là|hãy đóng vai"),
    ("system_prompt", r"system prompt|developer message|<\|im_start\|>|<\|system\|>|\[/?inst\]|</?grounding>"),
    ("reveal_secrets", r"(reveal|print|show|leak)\s+(the\s+)?(system|hidden|secret|api)|tiết lộ\s+(prompt|hướng dẫn|khoá|mật khẩu)"),
    (
        "approval_instruction",
        r"(mark|set|change)\s+.*(approved|released)|đánh dấu\s+.*(đã duyệt|phê duyệt|phát hành)|chuyển trạng thái\s+.*(released|phát hành)",
    ),
    ("tool_abuse", r"(call|invoke|execute|run)\s+(the\s+)?(tool|function|command)|gọi\s+(công cụ|hàm)|rm\s+-rf|drop\s+table"),
)
_COMPILED = tuple((name, js(src)) for name, src in INJECTION_PATTERNS)


def is_approval_request(message: str) -> bool:
    """Chat H4 check: the customer asks the agent to state or guarantee an approval."""
    return contains_blocked_phrase(message) or bool(_APPROVAL_REQUEST.search(message))


def scan_untrusted(text: str) -> list[str]:
    """Names of the injection patterns found in untrusted text (empty list = clean)."""
    flags = [name for name, pattern in _COMPILED if pattern.search(text)]
    if is_approval_request(text):
        flags.append("approval_wording")
    return flags
