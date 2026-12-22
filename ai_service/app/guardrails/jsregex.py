"""Compile JavaScript regex sources with JavaScript semantics.

JS regexes without the `u` flag treat `\\b` and `\\d` as ASCII-only, while case-insensitive matching
still folds non-ASCII letters (`Nếu` == `nếu`). Python's `re` is Unicode-aware for `\\b` and `\\d`, so the
ported patterns translate both tokens to explicit ASCII classes and keep `re.IGNORECASE` Unicode-aware.
"""

from __future__ import annotations

import re

_WORD = "[A-Za-z0-9_]"
_ASCII_BOUNDARY = f"(?:(?<={_WORD})(?!{_WORD})|(?<!{_WORD})(?={_WORD}))"


def _translate(source: str) -> str:
    out: list[str] = []
    i = 0
    while i < len(source):
        ch = source[i]
        if ch == "\\" and i + 1 < len(source):
            nxt = source[i + 1]
            if nxt == "b":
                out.append(_ASCII_BOUNDARY)
            elif nxt == "d":
                out.append("[0-9]")
            else:
                out.append(ch + nxt)
            i += 2
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def js(source: str, ignore_case: bool = True) -> re.Pattern[str]:
    """Compile a JS regex source (no `u` flag, `\\b`/`\\d` outside character classes)."""
    return re.compile(_translate(source), re.IGNORECASE if ignore_case else 0)
