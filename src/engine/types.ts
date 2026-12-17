import type { IsoDate } from '../data/types'

/** Evidence trust tier (BRD 5.5). */
export type FactSource = 'Tier A' | 'Tier B' | 'Tier C'
export type FactUnit = 'VND' | '%' | 'ratio' | 'days' | 'week' | 'date' | 'score' | 'count' | 'text'

/** Immutable, provenance-carrying number or label. `value` is VND when unit === 'VND'. */
export interface Fact {
  /** e.g. F-SME0001-B0 */
  id: string
  value: number | string
  unit: FactUnit
  label: string
  source: FactSource
  formula?: string
}

export type RuleId = 'A01' | 'A02' | 'A03' | 'A04' | 'A05' | 'A06' | 'A07' | 'A08' | 'A09' | 'A10'
export type RuleState = 'PASS' | 'FAIL' | 'UNKNOWN' | 'N/A'

export interface RuleResult {
  rule: RuleId
  title: string
  state: RuleState
  /** Vietnamese block / unknown reason, or short pass note */
  reason: string
  /** Vietnamese remediation, null when PASS or N/A */
  remediation: string | null
  factId: string
}

/** `Regime` names follow BRD 5.4. */
export type RegimeId = 'STANDARD' | 'URGENT' | 'DOC_CONSTRAINED'

export interface Weights {
  /** cost */
  C: number
  /** timing */
  T: number
  /** repayment capacity */
  R: number
  /** evidence */
  E: number
}

export type Stage1State = 'COMPLETE' | 'PARTIAL' | 'CONDITIONAL' | 'BLOCKED'
export type PlanRole = 'PRIMARY' | 'SUPPLEMENTARY'

export interface Forecast {
  /** B[0] = opening cash, B[1..26] = end of week k. Length 27. VND. */
  B: readonly number[]
  minB: number
  /** trough week (1..26) */
  minWeek: number
  firstNegWeek: number | null
  negWeeks: number
  negWeeksNear: number
  negWeeksMedium: number
  /** recovery week: first k >= minWeek with B(k) >= S */
  recoveryWeek: number | null
  /** buffer S, VND (14/30 x OpEx_mo, floor 30M, nearest 1,000) */
  S: number
  /** factual deficit F = max(0, -min B) */
  F: number
  /** exact need N = max(0, S - min B) */
  N: number
  /** N ceiled to 1,000,000 for UI */
  nCeil: number
  /** buffer gap N - F */
  bufferGap: number
  criticalDate: IsoDate | null
  /** days from snapshot to critical date, null when none */
  slackDays: number | null
  b26: number
  /** P05 sensitivity */
  sensitivity: readonly { days: 7 | 14 | 21; S: number; N: number }[]
  factIds: {
    B0: string
    minB: string
    S: string
    F: string
    N: string
    slack: string
  }
}

export interface Sizing {
  /** funding-source value usable, VND (Infinity when not source-limited) */
  sourceValue: number
  capacity: number
  q: number
  /** coverage of N, 0..1+ */
  cover: number
  ratePct: number
  feePct: number
  disbursementDays: number
  useDays: number
  tenorDays: number
  cost: number
  costPctOfQ: number
  /** P06 lead-time gate */
  p06: 'PASS' | 'FAIL'
  datedRepayment: { date: IsoDate; label: string } | null
  sourceLabel: string
}

export interface ScoreBreakdown {
  C: number
  T: number
  R: number
  E: number
  score: number
}

export interface ProductEvaluation {
  productId: string
  name: string
  lender: string
  isVpbank: boolean
  simulated: boolean
  /** product inside the case's advisory scope (BR-SCOPE-01) */
  inScope: boolean
  rules: readonly RuleResult[]
  /** FAIL > UNKNOWN > PASS */
  overall: 'PASS' | 'FAIL' | 'UNKNOWN'
  /** first failing rule (primary block reason) */
  block: RuleResult | null
  role: PlanRole
  stage1: Stage1State
  /** why Stage 1 is not COMPLETE (Vietnamese) */
  stage1Notes: readonly string[]
  late: boolean
  sizing: Sizing | null
  score: ScoreBreakdown | null
  /** 1-based rank among PRIMARY plans, null if not ranked */
  rank: number | null
  /** fact ids registered for this plan */
  factIds: readonly string[]
}

export type Decision =
  | 'NO_ACTION'
  | 'BUFFER_ONLY'
  | 'BORROW'
  | 'NON_CREDIT'
  | 'COMBINED'
  | 'DO_NOT_BORROW'
  | 'CONDITIONAL'
  | 'NO_FEASIBLE_PLAN'
  | 'INSUFFICIENT_DATA'

export interface PlanComponent {
  productId: string
  q: number
  cost: number
  costPctOfQ: number
}

export interface HeadlinePlan {
  components: readonly PlanComponent[]
  /** sum of component draws */
  totalQ: number
  totalCost: number
  /** main product draw sized to N, before netting the supplementary draw */
  mainQGross: number
}

export type TriggerCode = 'T01' | 'T02' | 'T03' | 'T04' | 'T05' | 'T06' | 'T07' | 'T08'
export type PriorityCode = 'P1' | 'P2' | 'P3'

export interface Triage {
  triggers: readonly { code: TriggerCode; label: string; detail: string }[]
  /** null = monitoring only (N = 0) */
  priority: PriorityCode | null
  route: 'ADVISORY' | 'NON_CREDIT_ONLY'
  queue: 'NORMAL' | 'LOW_PRIORITY'
  /** business_id + issue_type + snapshot_version */
  dedupeKey: string
}

export interface P08Result {
  triggered: boolean
  /** GM - OpEx, as ratio (e.g. -0.099) */
  marginGap: number
  opexMonthly: number
  need: number
  factId: string
  /** P09: >= 20 negative weeks AND B(26) < 0 */
  structuralAudit: boolean
}

export interface WhatIfDeltas {
  /** % change applied to every weekly inflow, -50..+50 */
  inflowPct: number
  /** % change applied to every weekly outflow */
  outflowPct: number
  /** delay (positive) or advance (negative) all inflows by whole weeks */
  inflowShiftWeeks: number
  /** change of opening cash, VND */
  openingCashDelta: number
  /** discrete weekly cash deltas ΔB_j (negative = extra outflow such as Tet bonus or CIT) */
  cashDeltas: readonly CashDelta[]
  /** P05 buffer horizon */
  bufferDays: 7 | 14 | 21
  /** moves the critical AP date (negative = earlier, e.g. -10 for the Urgent counterfactual) */
  criticalDateShiftDays: number
  /** RM weight override, normalised with floor 0.10 */
  weights: Weights | null
  /** verified upload of all missing Circular 39 documents */
  uploadDocs: boolean
  /** OCR of signed order confirmed by RM (Tier B) */
  ocrVerified: boolean
  /** RM-certified inventory list (Tier C -> Tier B) */
  stockCertified: boolean
  /** RM-confirmed dated repayment source for non-dated plans */
  repaymentDated: boolean
}

export interface CashDelta {
  week: number
  amount: number
  label: string
}

export interface RankingRow {
  rank: number | null
  productId: string
  stage1: Stage1State
  q: number
  coverPct: number
  ratePct: number
  feePct: number
  disbursementDays: number
  cost: number
  costPctOfQ: number
  score: number
  late: boolean
  role: PlanRole
}
