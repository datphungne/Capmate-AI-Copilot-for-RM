import { whatIf, type CaseAnalysis } from '@/engine'

/** "Customers pay two weeks late": the everyday risk shown next to every forecast. */
export const LATE_WEEKS = 2

export function lateScenario(analysis: CaseAnalysis): CaseAnalysis {
  return whatIf(analysis.sme, { ...analysis.deltas, inflowShiftWeeks: analysis.deltas.inflowShiftWeeks + LATE_WEEKS })
}
