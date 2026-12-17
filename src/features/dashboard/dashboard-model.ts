import { useCallback, useEffect, useState } from 'react'
import { businessToken } from '@/data/cases'
import type { Portfolio, Sme } from '@/data/types'
import { quickTriage } from '@/engine/analyze'
import type { PriorityCode } from '@/engine/types'
import { usePortfolio } from '@/hooks/usePortfolio'

/** One scanned profile, reduced to what the dashboard aggregates. */
export interface ScanRow {
  id: string
  token: string
  priority: PriorityCode | null
  slackDays: number | null
  need: number
  firstNegWeek: number | null
  criticalDate: string | null
}

const cache = new WeakMap<Portfolio, readonly ScanRow[]>()

function toRow(sme: Sme): ScanRow {
  const { forecast, triage } = quickTriage(sme)
  return {
    id: sme.id,
    token: businessToken(sme.id),
    priority: triage.priority,
    slackDays: forecast.slackDays,
    need: forecast.N,
    firstNegWeek: forecast.firstNegWeek,
    criticalDate: forecast.criticalDate,
  }
}

export function scanPortfolio(p: Portfolio): readonly ScanRow[] {
  const hit = cache.get(p)
  if (hit) return hit
  const rows = p.smes.map(toRow)
  cache.set(p, rows)
  return rows
}

export type DashboardScan =
  | { status: 'loading' }
  | { status: 'error'; message: string; retry: () => void }
  | { status: 'ready'; rows: readonly ScanRow[]; asof: string }

/** Loads the portfolio and runs the 06:00 triage over it, yielding to the browser so the skeleton paints first. */
export function useDashboardScan(): DashboardScan {
  const state = usePortfolio()
  const [, setTick] = useState(0)
  const retry = useCallback(() => state.retry(), [state])
  const data = state.status === 'ready' ? state.data : null
  const rows = data ? cache.get(data) : undefined

  useEffect(() => {
    if (!data || cache.has(data)) return
    const id = window.setTimeout(() => {
      scanPortfolio(data)
      setTick((n) => n + 1)
    }, 30)
    return () => window.clearTimeout(id)
  }, [data])

  if (state.status === 'error') return { status: 'error', message: state.message, retry }
  if (data && rows) return { status: 'ready', rows, asof: data.asof }
  return { status: 'loading' }
}
