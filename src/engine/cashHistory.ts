/**
 * What actually happened on the client's account in the last 12 full months, taken from bank statements,
 * plus a reality check of the 26-week forecast against it. Pure functions: the forecast itself never changes.
 */
import type { Sme } from '../data/types'
import { toVnd } from './units'

export type CostGroup = 'supplier' | 'payroll' | 'rent' | 'interest' | 'other'

/** One profile in public/data/cash-history.json, in thousand VND. */
export interface RawCashHistory {
  open: number
  close: number
  in: readonly number[]
  out: readonly number[]
  /** in and out during the first days of the current month, before the snapshot date */
  recent: readonly [number, number]
  groups: readonly number[]
}

export interface RawCashHistoryFile {
  months: readonly string[]
  groups: readonly CostGroup[]
  smes: Readonly<Record<string, RawCashHistory>>
}

export interface MonthPoint {
  /** `2026-11` */
  month: string
  in: number
  out: number
  /** balance at the end of the month */
  balance: number
}

export interface CashHistory {
  months: readonly MonthPoint[]
  /** latest statement balance */
  current: number
  /** money out by purpose over the 12 months, largest first */
  costs: readonly { group: CostGroup; total: number; share: number }[]
  totalIn: number
  totalOut: number
}

export const COST_LABEL: Readonly<Record<CostGroup, string>> = {
  supplier: 'Trả nhà cung cấp',
  payroll: 'Lương',
  rent: 'Mặt bằng',
  interest: 'Lãi vay',
  other: 'Điện nước và chi khác',
}

/** Months used as "recently": long enough to smooth one bad month, short enough to be current. */
export const RECENT_MONTHS = 3
const FORECAST_WEEKS = 13
const WEEKS_PER_MONTH = 52 / 12
/** Below this gap the forecast and the recent past are described as about the same. */
const SIMILAR_GAP = 0.1

const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0)

export function buildCashHistory(file: RawCashHistoryFile, id: string): CashHistory | null {
  const raw = file.smes[id]
  if (!raw || raw.in.length !== file.months.length || raw.out.length !== file.months.length) return null
  let balance = raw.open
  const months = file.months.map((month, i): MonthPoint => {
    const moneyIn = raw.in[i] ?? 0
    const moneyOut = raw.out[i] ?? 0
    balance += moneyIn - moneyOut
    return { month, in: toVnd(moneyIn), out: toVnd(moneyOut), balance: toVnd(balance) }
  })
  const grouped = sum(raw.groups)
  const costs = file.groups
    .map((group, i) => ({ group, total: toVnd(raw.groups[i] ?? 0), share: grouped > 0 ? (raw.groups[i] ?? 0) / grouped : 0 }))
    .sort((a, b) => b.total - a.total)
  return { months, current: toVnd(raw.close), costs, totalIn: toVnd(sum(raw.in)), totalOut: toVnd(sum(raw.out)) }
}

export interface RealityCheck {
  /** average money in per month over the last RECENT_MONTHS full months */
  actualMonthly: number
  /** average money in per month the forecast expects in the next quarter */
  forecastMonthly: number
  verdict: 'higher' | 'similar' | 'lower'
}

/** Does the forecast expect more money in than the client has really been collecting? */
export function checkForecast(history: CashHistory, sme: Pick<Sme, 'in26'>): RealityCheck {
  const actualMonthly = sum(history.months.slice(-RECENT_MONTHS).map((m) => m.in)) / RECENT_MONTHS
  const forecastMonthly = (toVnd(sum(sme.in26.slice(0, FORECAST_WEEKS))) / FORECAST_WEEKS) * WEEKS_PER_MONTH
  const gap = actualMonthly > 0 ? forecastMonthly / actualMonthly - 1 : forecastMonthly > 0 ? 1 : 0
  return { actualMonthly, forecastMonthly, verdict: gap > SIMILAR_GAP ? 'higher' : gap < -SIMILAR_GAP ? 'lower' : 'similar' }
}

/** `2026-11` -> `11/2026` */
export function monthLabel(month: string): string {
  const [y, m] = month.split('-')
  return `${Number(m)}/${y}`
}
