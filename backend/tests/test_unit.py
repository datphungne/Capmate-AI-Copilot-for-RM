import pytest
from pydantic import ValidationError

from app.schemas.entities import IntakeIn, SmeIn
from app.services.logic import can_move, can_query


def test_consent_requires_all_three_scopes():
    assert not can_query({"scopes": {"bank_statements": "ACTIVE", "e_invoices": "ACTIVE", "cic": "REVOKED"}})
    assert can_query({"scopes": {"bank_statements": "ACTIVE", "e_invoices": "ACTIVE", "cic": "ACTIVE"}})


def test_transition_guard():
    active = {"scopes": {key: "ACTIVE" for key in ("bank_statements", "e_invoices", "cic")}}
    assert can_move("DETECTED", "INVESTIGATING", None)
    assert not can_move("DETECTED", "RELEASED", active)
    assert not can_move("INVESTIGATING", "EVALUATING", None)
    assert can_move("INVESTIGATING", "EVALUATING", active)


def test_intake_validation():
    with pytest.raises(ValidationError):
        IntakeIn(businessToken="invalid", scope="m", segment="sme", industry="", needEstimateVnd=-1, dueDate="2026-99-99")


def test_sme_forecast_length():
    with pytest.raises(ValidationError):
        SmeIn(id="SME0001", sc="m", hkd=0, cash=0, in26=[1], out26=[1])
