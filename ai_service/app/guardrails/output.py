"""Output guard applied to every generated text (chat reply, draft section), mock or real (design 2.3 step 6).

1. H4: sanitize blocked wording; stamp the advisory notice when anything was stripped or when required.
2. NFR-01: drop `[F-...]` citations that are not facts of this case.
3. H3 / P08 / BR-SCOPE-01: flag product ids the reader may not see.
4. NFR-01: flag money / percentage figures not present in the grounding payload.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass, field

from app.guardrails.grounding import Figure, cited_fact_ids, strip_invalid_citations, ungrounded_figures
from app.guardrails.wording import ensure_advisory_notice, sanitize_wording

# Product ids such as P-VPB-REV; never matched inside an identifier (fact ids like F-SME0001-P-EXIST-RATE).
_PRODUCT_ID = re.compile(r"(?<![\w-])P-[A-Z]{2,}(?:-[A-Z0-9]+)*\b")
_CITATION = re.compile(r"\[F-[A-Za-z0-9_.-]+\]")


@dataclass
class OutputCheck:
    text: str
    stripped: bool
    cited: list[str]
    removed_citations: list[str] = field(default_factory=list)
    ungrounded: list[Figure] = field(default_factory=list)
    leaked_products: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return bool(self.text.strip()) and not self.ungrounded and not self.leaked_products

    def problems(self) -> list[str]:
        out = [f"ungrounded figure '{f.raw}'" for f in self.ungrounded]
        out += [f"product not allowed '{p}'" for p in self.leaked_products]
        if not self.text.strip():
            out.append("empty text")
        return out


def check_output(
    text: str,
    *,
    allowed_values: set[float],
    valid_fact_ids: Iterable[str],
    visible_products: set[str],
    force_notice: bool = False,
) -> OutputCheck:
    sanitized = sanitize_wording(text)
    stripped = sanitized != text
    cleaned, removed = strip_invalid_citations(sanitized, valid_fact_ids)
    leaked = sorted({p for p in _PRODUCT_ID.findall(_CITATION.sub(" ", cleaned)) if p not in visible_products})
    ungrounded = ungrounded_figures(cleaned, allowed_values)
    final = ensure_advisory_notice(cleaned) if stripped or force_notice else cleaned
    return OutputCheck(final, stripped, cited_fact_ids(final), removed, ungrounded, leaked)
