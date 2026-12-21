TRANSITIONS = {
    "DETECTED": {"INVESTIGATING", "CLOSED"},
    "INVESTIGATING": {"WAITING_FOR_CUSTOMER", "EVALUATING", "CLOSED"},
    "WAITING_FOR_CUSTOMER": {"INVESTIGATING", "EVALUATING", "CLOSED"},
    "EVALUATING": {"WAITING_FOR_CUSTOMER", "PENDING_RM_REVIEW", "CLOSED"},
    "PENDING_RM_REVIEW": {"EVALUATING", "RETURNED", "CLOSED"},
    "APPROVED": {"RETURNED", "CLOSED"},
    "RELEASED": {"CLOSED"},
    "RETURNED": {"INVESTIGATING", "EVALUATING", "CLOSED"},
    "CLOSED": set(),
    "REVOKED": {"INVESTIGATING", "CLOSED"},
}
SCOPES = ("bank_statements", "e_invoices", "cic")


def can_query(consent: dict | None) -> bool:
    return bool(consent) and all(consent.get("scopes", {}).get(scope) == "ACTIVE" for scope in SCOPES)


def can_move(current: str, target: str, consent: dict | None) -> bool:
    return target in TRANSITIONS.get(current, set()) and (target not in {"EVALUATING", "PENDING_RM_REVIEW"} or can_query(consent))
