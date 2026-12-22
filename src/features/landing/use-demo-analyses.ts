import { businessName } from '@/data/business-names'
import { useCallback, useEffect, useState } from 'react'
import { CASES, DEMO_CASE_IDS, type DemoCaseId } from '@/data/cases'
import { loadDemoSnapshot } from '@/data/loader'
import { analyzeCase, urgentCounterfactual, type CaseAnalysis } from '@/engine'

export interface DemoAnalysis {
  id: DemoCaseId
  token: string
  segment: string
  base: CaseAnalysis
  /** critical date moved 10 days earlier (BRD Urgent Counterfactual) */
  urgent: CaseAnalysis
}

export type DemoAnalysesState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; cases: readonly DemoAnalysis[] }

/** Runs the real engine on the four demo SMEs (about 25 KB snapshot, no full portfolio download). */
export function useDemoAnalyses(): { state: DemoAnalysesState; retry: () => void } {
  const [state, setState] = useState<DemoAnalysesState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let alive = true
    loadDemoSnapshot()
      .then((portfolio) => {
        if (!alive) return
        const cases: DemoAnalysis[] = []
        for (const id of DEMO_CASE_IDS) {
          const sme = portfolio.smes.find((s) => s.id === id)
          if (!sme) continue
          const meta = CASES[id]
          cases.push({
            id,
            token: businessName(id),
            segment: meta.segment,
            base: analyzeCase(sme),
            urgent: urgentCounterfactual(sme),
          })
        }
        if (cases.length === 0) setState({ status: 'error', message: 'Gói dữ liệu demo không có hồ sơ nào.' })
        else setState({ status: 'ready', cases })
      })
      .catch((e: unknown) => {
        if (alive) setState({ status: 'error', message: e instanceof Error ? e.message : 'Không tải được dữ liệu demo.' })
      })
    return () => {
      alive = false
    }
  }, [attempt])

  const retry = useCallback(() => {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }, [])

  return { state, retry }
}
