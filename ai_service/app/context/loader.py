"""Resolve the CaseContext of a request: inline context first, else the exported fixture by case id.

Top-level `consent` / `case_state` overrides (set by the backend from its database, design 3b item 1)
always win over whatever the inline context or the fixture says. For a case that has a fixture, the
policy fields (POLICY_FIELDS: P08 lock, scope, kind, token, decision) always come from the fixture.
"""

from __future__ import annotations

import json
from functools import cache
from pathlib import Path

from app.context.models import CaseContext, CaseState, Consent
from app.errors import AIError

FIXTURES_DIR = Path(__file__).resolve().parents[1] / "fixtures"
POLICY_FIELDS = ("business_token", "kind", "scope", "p08", "decision", "decision_reason")


class ContextStore:
    def __init__(self, fixtures_dir: Path = FIXTURES_DIR) -> None:
        self._dir = fixtures_dir / "cases"

    def case_ids(self) -> list[str]:
        return sorted(p.stem for p in self._dir.glob("*.json"))

    def load(self, case_id: str) -> CaseContext:
        return _load_fixture(self._dir, case_id.upper()).model_copy(deep=True)

    def resolve(
        self,
        case_id: str | None,
        inline: CaseContext | None,
        consent: Consent | None = None,
        case_state: CaseState | None = None,
    ) -> CaseContext:
        if inline is not None and case_id and inline.case_id.upper() != case_id.upper():
            raise AIError(422, "context_mismatch", "context.case_id does not match case_id")
        if inline is not None:
            ctx = inline.model_copy(deep=True)
            locked = self._locked_policy(ctx.case_id)
            if locked:
                ctx = ctx.model_copy(update=locked)
        elif case_id:
            ctx = self.load(case_id)
        else:
            raise AIError(422, "context_missing", "Provide case_id or context")
        updates: dict[str, object] = {}
        if consent is not None:
            updates["consent"] = consent
        if case_state is not None:
            updates["case_state"] = case_state
        return ctx.model_copy(update=updates) if updates else ctx

    def _locked_policy(self, case_id: str) -> dict[str, object]:
        """Guardrail-relevant fields of a known case come from the fixture, never from the client.

        Inline facts and figures are accepted (they may be fresher), but a client must not be able to
        switch off the P08 DO_NOT_BORROW lock, change the product scope or impersonate another token.
        """
        try:
            fixture = self.load(case_id)
        except AIError:
            return {}
        return {field: getattr(fixture, field) for field in POLICY_FIELDS}


@cache
def _load_fixture(directory: Path, case_id: str) -> CaseContext:
    if not case_id.replace("_", "").replace("-", "").isalnum():
        raise AIError(422, "invalid_case_id", "Invalid case id")
    path = directory / f"{case_id}.json"
    if not path.is_file():
        raise AIError(404, "case_not_found", f"No context fixture for case {case_id}")
    return CaseContext.model_validate(json.loads(path.read_text(encoding="utf-8")))
