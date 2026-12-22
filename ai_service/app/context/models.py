"""CaseContext: the case facts the AI service reads (design 2.2 + 3b item 2).

The analysis engine (forecast, Appendix A rules, scoring, P08) stays in the TypeScript frontend;
fixtures are exported from it by scripts/export-ai-fixtures.ts. Every money field is in VND.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

ConsentState = Literal["ACTIVE", "REVOKED", "NONE"]
CaseState = Literal[
    "DETECTED",
    "INVESTIGATING",
    "WAITING_FOR_CUSTOMER",
    "EVALUATING",
    "PENDING_RM_REVIEW",
    "APPROVED",
    "RELEASED",
    "RETURNED",
    "CLOSED",
    "REVOKED",
]
SCOPES = ("bank_statements", "e_invoices", "cic")


class _Model(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="ignore")


class Consent(_Model):
    bank_statements: ConsentState = "NONE"
    e_invoices: ConsentState = "NONE"
    cic: ConsentState = "NONE"

    def active(self) -> bool:
        return all(getattr(self, s) == "ACTIVE" for s in SCOPES)

    def inactive_scopes(self) -> list[str]:
        return [s for s in SCOPES if getattr(self, s) != "ACTIVE"]


class Fact(_Model):
    value: float | str
    unit: str
    label: str
    tier: str = "Tier A"
    source: str = ""


class Week(_Model):
    k: int
    start: str
    end: str
    inflow: float = 0
    outflow: float = 0
    balance: float


class ForecastFactIds(_Model):
    b0: str
    min_balance: str
    safety_buffer: str
    shortfall: str
    need: str
    slack: str


class Forecast(_Model):
    asof: str = "2026-12-03"
    b0: float
    buffer_days: int = 14
    opex_monthly: float
    weeks: list[Week] = Field(min_length=26, max_length=26)
    min_balance: float
    min_week: int
    first_neg_week: int | None = None
    neg_weeks: int = 0
    recovery_week: int | None = None
    safety_buffer: float
    shortfall: float
    need: float
    need_ceil: float
    critical_date: str | None = None
    slack_days: int | None = None
    b26: float
    fact_ids: ForecastFactIds


class BlockedRule(_Model):
    rule: str
    reason: str


class DatedRepayment(_Model):
    date: str
    label: str


class Option(_Model):
    product_id: str
    provider: str
    name: str
    segment: str = "all"
    is_vpbank: bool = False
    in_scope: bool = True
    overall: str = "PASS"
    passed: bool = Field(default=True, alias="pass")
    blocked_rules: list[BlockedRule] = []
    stage1: str = "BLOCKED"
    role: str = "PRIMARY"
    q: float | None = None
    rate: float | None = None
    cost: float | None = None
    score: float | None = None
    rank: int | None = None
    fact_ids: list[str] = []
    dated_repayment: DatedRepayment | None = None


class HeadlineComponent(_Model):
    product_id: str
    q: float
    cost: float


class Headline(_Model):
    components: list[HeadlineComponent]
    total_q: float
    total_cost: float


class VpbankAlt(_Model):
    product_id: str | None = None
    name: str | None = None
    q: float | None = None
    cost: float | None = None
    score_delta: float | None = None
    blocked_by: str | None = None
    fact_ids: list[str] = []


class Lever(_Model):
    id: str
    title: str
    description: str = ""
    impact_vnd: float = 0
    impact_kind: Literal["monthly", "one_off", "none"] = "none"
    is_scenario: bool = False
    fact_id: str | None = None


class Document(_Model):
    id: str
    title: str
    status: Literal["VERIFIED", "MISSING", "PENDING_CONFIRMATION"] = "MISSING"
    tier: str = "B"
    required_for: str = "Thông tư 39"


class DocsSummary(_Model):
    verified: int = 0
    total: int = 0
    missing: list[str] = []


class ContractDocument(_Model):
    document_id: str
    value_vnd: float
    cost_vnd: float
    signed_date: str
    delivery_date: str
    collection_date: str


class Question(_Model):
    id: str
    text: str
    why: str = ""


class ArConflict(_Model):
    confirmed: float
    open: float
    flagged: float
    overdue: float


class SalesOrder(_Model):
    value: float
    cost: float
    delivery_date: str
    collection_date: str


class OverdueAr(_Model):
    count: int = 0
    amount: float = 0


class PayablesSoon(_Model):
    count: int = 0
    amount: float = 0
    first_date: str | None = None


class Payable(_Model):
    date: str
    amount: float
    status: str


class Profile(_Model):
    bank: str = ""
    legal_form: str = ""
    years_operating: float = 0
    revenue_12m: float = 0
    inflow_26w: float = 0
    gross_margin: float = 0
    opex_ratio: float = 0
    opex_monthly: float = 0
    cic_group: int = 1
    overdue_debt_flag: bool = False
    einvoice: bool = False
    has_statement: bool = False
    has_tax_return: bool = False
    collateral_type: str = "khong"
    collateral_value: float = 0
    free_limit: float = 0
    confirmed_ar: float = 0
    export_docs: float = 0
    overdue_ar: OverdueAr = OverdueAr()
    payables_soon: PayablesSoon = PayablesSoon()
    payables: list[Payable] = []
    sales_order: SalesOrder | None = None


class P08(_Model):
    triggered: bool = False
    reason: str = ""
    fact_id: str = ""
    margin_gap: float = 0
    opex_monthly: float = 0
    structural_audit: bool = False


class CaseContext(_Model):
    case_id: str = Field(pattern=r"^[A-Za-z0-9_-]{3,32}$")
    business_token: str
    kind: Literal["demo", "hkd"] = "demo"
    segment: str = ""
    scope: Literal["market", "vpbank"] = "market"
    consent: Consent = Consent()
    case_state: CaseState = "DETECTED"
    decision: str = ""
    decision_reason: str = ""
    profile: Profile = Profile()
    p08: P08 = P08()
    facts: dict[str, Fact] = {}
    forecast: Forecast
    options: list[Option] = []
    headline: Headline | None = None
    vpbank_alt: VpbankAlt | None = None
    non_credit_levers: list[Lever] = []
    documents: list[Document] = []
    docs_summary: DocsSummary = DocsSummary()
    contract_documents: list[ContractDocument] = []
    inventory_certification_needed: bool = False
    clarifying_questions: list[Question] = []
    ar_conflict: ArConflict | None = None
    draft_text: str | None = None

    @property
    def released(self) -> bool:
        return self.case_state == "RELEASED"

    def valid_fact_ids(self, candidates: list[str | None]) -> list[str]:
        """De-duplicated candidates that exist in the fact store (NFR-01)."""
        out: list[str] = []
        for fid in candidates:
            if fid and fid not in out and fid in self.facts:
                out.append(fid)
        return out

    def option(self, product_id: str) -> Option | None:
        return next((o for o in self.options if o.product_id == product_id), None)

    def financial_values(self) -> set[float]:
        """Every non-trivial money / ratio value of the case (used by the H1 leak check)."""
        f = self.forecast
        values = {float(x.value) for x in self.facts.values() if isinstance(x.value, int | float) and x.unit in {"VND", "ratio", "%"}}
        values.update({f.b0, f.min_balance, f.safety_buffer, f.shortfall, f.need, f.need_ceil, f.b26})
        values.update(w.balance for w in f.weeks)
        for o in self.options:
            values.update(v for v in (o.q, o.cost, o.rate) if v is not None)
        return {v for v in values if abs(v) >= 1000 or 0 < abs(v) < 1}
