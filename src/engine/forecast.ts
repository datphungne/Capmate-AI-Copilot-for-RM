import type { IsoDate } from '../data/types'
import { addDays, daysFromAsof, weekLabel } from './dates'
import { type FactStore, factId } from './facts'
import type { CashDelta, Forecast } from './types'
import { at, ceilMillion, roundThousand } from './units'

export const WEEKS = 26
export const MIN_BUFFER_VND = 30_000_000

export interface ForecastInput {
  caseId: string
  /** all money in VND */
  openingCash: number
  inflows: readonly number[]
  outflows: readonly number[]
  opexMonthly: number
  /** 7 | 14 | 21 (P05); default 14 */
  bufferDays?: number
  criticalDate: IsoDate | null
  cashDeltas?: readonly CashDelta[]
}

/** S = max(days/30 x OpEx_mo, 30,000,000) rounded to nearest 1,000 VND (BR-PARAM P02). */
export function bufferS(opexMonthly: number, bufferDays: number): number {
  return roundThousand(Math.max((bufferDays / 30) * opexMonthly, MIN_BUFFER_VND))
}

/**
 * 26-week forecast. B(0) = opening cash, B(k) = B(k-1) + inflow(k) - outflow(k) + sum ΔB_j(k).
 * F = max(0, -min B(k)); N = max(0, S - min B(k)) (BR-CASH-01, BR-PARAM P03).
 * All amounts in VND. Facts are registered in `store` when given.
 */
export function computeForecast(input: ForecastInput, store?: FactStore): Forecast {
  const id = input.caseId
  const bufferDays = input.bufferDays ?? 14
  const deltaByWeek = new Array<number>(WEEKS + 1).fill(0)
  for (const d of input.cashDeltas ?? []) {
    if (d.week >= 1 && d.week <= WEEKS) deltaByWeek[d.week] = (deltaByWeek[d.week] ?? 0) + d.amount
  }

  const B: number[] = [input.openingCash]
  let b = input.openingCash
  for (let k = 1; k <= WEEKS; k++) {
    b += at(input.inflows, k - 1) - at(input.outflows, k - 1) + at(deltaByWeek, k)
    B.push(Math.round(b))
  }

  let minB = Infinity
  let minWeek = 1
  for (let k = 1; k <= WEEKS; k++) {
    const v = at(B, k)
    if (v < minB) {
      minB = v
      minWeek = k
    }
  }
  let firstNegWeek: number | null = null
  let negWeeks = 0
  let negWeeksNear = 0
  let negWeeksMedium = 0
  for (let k = 1; k <= WEEKS; k++) {
    if (at(B, k) < 0) {
      negWeeks++
      if (firstNegWeek === null) firstNegWeek = k
      if (k <= 13) negWeeksNear++
      else negWeeksMedium++
    }
  }

  const S = bufferS(input.opexMonthly, bufferDays)
  const F = Math.max(0, -minB)
  const N = Math.max(0, S - minB)
  let recoveryWeek: number | null = null
  for (let k = minWeek; k <= WEEKS; k++) {
    if (at(B, k) >= S) {
      recoveryWeek = k
      break
    }
  }
  const slackDays = input.criticalDate ? daysFromAsof(input.criticalDate) : null
  const sensitivity = ([7, 14, 21] as const).map((days) => {
    const s = bufferS(input.opexMonthly, days)
    return { days, S: s, N: Math.max(0, s - minB) }
  })

  const ids = {
    B0: factId(id, 'B0'),
    minB: factId(id, 'MINB'),
    S: factId(id, 'S'),
    F: factId(id, 'F'),
    N: factId(id, 'N'),
    slack: factId(id, 'SLACK'),
  }

  if (store) {
    store.put(ids.B0, at(B, 0), 'VND', 'Số dư khả dụng ban đầu B(0)', 'Tier A', 'B(0) = tiền khả dụng đầu kỳ')
    for (let k = 1; k <= WEEKS; k++) {
      store.put(
        factId(id, `B${k}`),
        at(B, k),
        'VND',
        `Số dư cuối tuần ${k} (${weekLabel(k)})`,
        'Tier A',
        'B(k) = B(k-1) + dòng tiền vào(k) - dòng tiền ra(k) + ΣΔB_j(k)',
      )
    }
    store.put(ids.minB, minB, 'VND', `Số dư thấp nhất min B(k), tuần ${minWeek}`, 'Tier A', 'min_{k=1..26} B(k)')
    store.put(factId(id, 'MINW'), minWeek, 'week', 'Tuần đáy dòng tiền', 'Tier A')
    store.put(
      ids.S,
      S,
      'VND',
      `Đệm an toàn S (${bufferDays} ngày OpEx, sàn 30 triệu)`,
      'Tier A',
      `S = max(${bufferDays}/30 × OpEx_tháng; 30.000.000) làm tròn 1.000`,
    )
    store.put(ids.F, F, 'VND', 'Thiếu hụt thực tế F', 'Tier A', 'F = max(0, -min B(k))')
    store.put(ids.N, N, 'VND', 'Nhu cầu vốn bổ sung N', 'Tier A', 'N = max(0, S - min B(k))')
    store.put(factId(id, 'NCEIL'), ceilMillion(N), 'VND', 'N làm tròn lên 1 triệu (hiển thị)', 'Tier A', 'ceil(N / 1.000.000) × 1.000.000')
    store.put(factId(id, 'GAP'), N - F, 'VND', 'Chênh lệch đệm (N - F)', 'Tier A', 'Buffer Gap = N - F')
    store.put(factId(id, 'NEGW'), negWeeks, 'count', 'Số tuần số dư âm', 'Tier A')
    if (firstNegWeek !== null) store.put(factId(id, 'FIRSTNEG'), firstNegWeek, 'week', 'Tuần âm đầu tiên', 'Tier A')
    if (recoveryWeek !== null) store.put(factId(id, 'REC'), recoveryWeek, 'week', 'Tuần phục hồi B(k) ≥ S', 'Tier A')
    store.put(factId(id, 'B26'), at(B, WEEKS), 'VND', 'Số dư tuần 26 B(26)', 'Tier A')
    if (input.criticalDate && slackDays !== null) {
      store.put(factId(id, 'CRIT'), input.criticalDate, 'date', 'Ngày thanh toán tới hạn quan trọng', 'Tier A')
      store.put(ids.slack, slackDays, 'days', 'Số ngày còn lại tới hạn (slack)', 'Tier A', 'slack = ngày tới hạn - 03/12/2026')
    }
    for (const s of sensitivity) {
      store.put(factId(id, `N${s.days}`), s.N, 'VND', `N với đệm ${s.days} ngày (P05)`, 'Tier A', `max(0, S${s.days} - min B(k))`)
    }
  }

  return {
    B,
    minB,
    minWeek,
    firstNegWeek,
    negWeeks,
    negWeeksNear,
    negWeeksMedium,
    recoveryWeek,
    S,
    F,
    N,
    nCeil: ceilMillion(N),
    bufferGap: N - F,
    criticalDate: input.criticalDate,
    slackDays,
    b26: at(B, WEEKS),
    sensitivity,
    factIds: ids,
  }
}

/** Shift an ISO date by whole days (used by What-If on the critical date). */
export function shiftDate(d: IsoDate, days: number): IsoDate {
  return addDays(d, days)
}
