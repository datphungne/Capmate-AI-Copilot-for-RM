import { createContext, useContext } from 'react'
import type { CaseAnalysis } from '@/engine/analyze'
import type { Portfolio, Sme } from '@/data/types'

export interface CaseContextValue {
  caseId: string
  sme: Sme
  portfolio: Portfolio
  /** locked baseline (no What-If deltas) */
  baseline: CaseAnalysis
  /** analysis with the current What-If deltas applied (equals baseline when not simulated) */
  analysis: CaseAnalysis
  simulated: boolean
}

export const CaseContext = createContext<CaseContextValue | null>(null)

export function useCase(): CaseContextValue {
  const v = useContext(CaseContext)
  if (!v) throw new Error('useCase must be used inside <CaseWorkspace>')
  return v
}
