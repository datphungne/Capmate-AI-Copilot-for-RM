import { useCallback, useEffect, useState } from 'react'
import { businessToken } from '@/data/cases'
import { rmBookIds } from '@/data/book'
import type { IndustryCode, Portfolio, Sme } from '@/data/types'
import { quickTriage } from '@/engine/analyze'
import { mateSuggestions } from '@/features/advice/mate-suggestions'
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
  route: 'ADVISORY' | 'NON_CREDIT_ONLY'
  /** P08 hard DO_NOT_BORROW lock */
  doNotBorrow: boolean
  industry: string
  industryCode: IndustryCode
  /** B[0..26], VND */
  balances: readonly number[]
  /** safety buffer S, VND */
  buffer: number
  minB: number
  scope: 'market' | 'vpbank'
  hkd: boolean
  /** unutilised existing credit limit, VND */
  freeLimit: number
  /** first Mate talking point when the client needs no loan (or should not borrow) */
  tip: string | null
}

const cache = new WeakMap<Portfolio, readonly ScanRow[]>()

function toRow(sme: Sme): ScanRow {
  const { forecast, triage, p08 } = quickTriage(sme)
  return {
    id: sme.id,
    token: businessToken(sme.id),
    priority: triage.priority,
    slackDays: forecast.slackDays,
    need: forecast.N,
    firstNegWeek: forecast.firstNegWeek,
    criticalDate: forecast.criticalDate,
    route: triage.route,
    doNotBorrow: p08.triggered,
    industry: sme.in,
    industryCode: sme.ic,
    balances: forecast.B,
    buffer: forecast.S,
    minB: forecast.minB,
    scope: sme.sc === 'v' ? 'vpbank' : 'market',
    hkd: sme.hkd === 1,
    freeLimit: sme.limf * 1000,
    tip: forecast.N <= 0 || p08.triggered || triage.route === 'NON_CREDIT_ONLY' ? (mateSuggestions({ sme, forecast, p08 }, 1)[0]?.title ?? null) : null,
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
  | { status: 'ready'; rows: readonly ScanRow[]; book: ReadonlySet<string>; asof: string }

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
  if (data && rows) return { status: 'ready', rows, book: rmBookIds(data.smes), asof: data.asof }
  return { status: 'loading' }
}
