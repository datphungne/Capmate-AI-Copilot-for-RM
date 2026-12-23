import { whatIf, type CaseAnalysis } from '@/engine'
import type { Fact } from '@/engine/types'

/** "Customers pay two weeks late": the everyday risk shown next to every forecast. */
export const LATE_WEEKS = 2
/** Below this rise the delay does not change what the RM has to check. */
export const LATE_RISK_MIN_RISE = 0.1

export function lateScenario(analysis: CaseAnalysis): CaseAnalysis {
  return whatIf(analysis.sme, { ...analysis.deltas, inflowShiftWeeks: analysis.deltas.inflowShiftWeeks + LATE_WEEKS })
}

/**
 * The late-payment need as a sourced figure, for cases that suggest a loan and where the delay matters.
 * It is a warning only: the suggested loan amount never changes because of it.
 */
export function lateRisk(analysis: CaseAnalysis, late: CaseAnalysis): Fact | null {
  const suggestsLoan = analysis.decision !== 'DO_NOT_BORROW' && analysis.decision !== 'NON_CREDIT' && (analysis.headline?.components.length ?? 0) > 0
  if (!suggestsLoan || late.forecast.N <= analysis.forecast.N * (1 + LATE_RISK_MIN_RISE)) return null
  return {
    id: `F-${analysis.caseId}-N-LATE${LATE_WEEKS}W`,
    value: late.forecast.N,
    unit: 'VND',
    label: `Số vốn cần nếu mọi khoản thu về chậm ${LATE_WEEKS} tuần`,
    source: 'Tier A',
    formula: `N = max(0, S − min B(k)), dời dòng tiền vào ${LATE_WEEKS} tuần`,
  }
}
