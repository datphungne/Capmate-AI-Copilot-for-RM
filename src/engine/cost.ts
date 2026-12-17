import type { Product, Sme } from '../data/types'
import { daysFromAsof, fmtDate } from './dates'
import { sourceValue } from './rules'
import type { Sizing } from './types'
import { vndShort } from './text'
import { toVnd } from './units'
import type { CaseView } from './view'

const HARD: readonly string[] = ['bat_dong_san', 'may_moc', 'so_tiet_kiem']
/** Team unsecured cap for P-VPB-REV (BRD 5.2 / assumption A05). */
export const REV_UNSECURED_CAP = 2_000_000_000

/**
 * Interest rate (annual ratio). Existing limits use the contracted rate; other products interpolate
 * r = r_min + factor × (r_max - r_min) with factor 0.15 / 0.55 / 0.85 / 1.00 for CIC 1 / 2 / 3 / 4-5,
 * +0.10 if operating < 3 years, capped at 1.00 (BR-RANK-02).
 */
export function rateOf(sme: Sme, p: Product): number {
  if (p.source === 'han_muc_hien_huu') return sme.limr
  const lo = p.rateMin
  const hi = p.rateMax || lo
  let f = sme.cic === 1 ? 0.15 : sme.cic === 2 ? 0.55 : sme.cic === 3 ? 0.85 : 1
  if (sme.yr < 3) f = Math.min(1, f + 0.1)
  return Math.round((lo + (hi - lo) * f) * 10000) / 10000
}

/** Indicative annualised cost = q × r × (d / 365) + q × fee_pct (BR-RANK-02). Not a statutory APR/IRR. */
export function indicativeCost(q: number, rate: number, useDays: number, feePct: number): number {
  return q * ((rate * useDays) / 365 + feePct)
}

/** Dated repayment source of a product (BR-CASH-02), or null when only a weekly forecast supports it. */
export function repaymentSource(sme: Sme, p: Product): { date: string; label: string } | null {
  switch (p.source) {
    case 'khoan_phai_thu':
      return sme.cf ? { date: sme.cf.d, label: `hoá đơn đã xác nhận ${vndShort(toVnd(sme.cf.a))}, thu dự kiến ${fmtDate(sme.cf.d)}` } : null
    case 'don_hang':
      return sme.so ? { date: sme.so.col, label: `hợp đồng ${vndShort(toVnd(sme.so.v))}, thu tiền ${fmtDate(sme.so.col)}` } : null
    case 'chung_tu_xuat':
      return sme.ex ? { date: sme.ex.d, label: `chứng từ xuất ${vndShort(toVnd(sme.ex.a))}, thu ${fmtDate(sme.ex.d)}` } : null
    case 'nong_san':
      return sme.hv ? { date: sme.hv, label: `tiền vụ mùa ${fmtDate(sme.hv)}` } : null
    default:
      return null
  }
}

/**
 * Days the money is used.
 * Dated source: collection date - snapshot - disbursement days.
 * No dated source: end of the recovery week (day 7×rec - 1) - disbursement days.
 * Minimum 7 days (matches the BRD ranking: PO 83d, REV 89d, EXIST 96d, FACT 66d).
 */
export function daysOfUse(sme: Sme, p: Product, recoveryWeek: number | null): number {
  const src = repaymentSource(sme, p)
  const raw = src ? daysFromAsof(src.date) - p.disbursementDays : 7 * (recoveryWeek ?? 27) - 1 - p.disbursementDays
  return Math.max(7, raw)
}

/** Size one plan from the Capacity Ledger: q = min(N, catalogue cap, advance_rate × verified source). */
export function sizePlan(v: CaseView, p: Product): Sizing | null {
  const f = v.forecast
  if (f.N <= 0) return null
  const sme = v.sme
  let cap = p.capVnd > 0 ? p.capVnd : Infinity
  if (p.id === 'P-VPB-REV' && !(HARD.includes(sme.col) || sme.col === 'hang_ton')) cap = REV_UNSECURED_CAP
  const src = sourceValue(v, p)
  const capacity = Math.min(cap, src === Infinity ? Infinity : src * p.advanceRate)
  const q = Math.min(f.N, capacity)
  const rate = rateOf(sme, p)
  const useDays = daysOfUse(sme, p, f.recoveryWeek)
  const cost = indicativeCost(q, rate, useDays, p.feePct)
  const dated = repaymentSource(sme, p)
  const slack = f.slackDays
  return {
    sourceValue: src,
    capacity,
    q,
    cover: q / f.N,
    ratePct: rate,
    feePct: p.feePct,
    disbursementDays: p.disbursementDays,
    useDays,
    tenorDays: p.maxTenorDays,
    cost,
    costPctOfQ: q > 0 ? cost / q : 0,
    p06: slack === null || p.disbursementDays <= slack ? 'PASS' : 'FAIL',
    datedRepayment: dated,
    sourceLabel: dated ? dated.label : f.recoveryWeek ? `dòng tiền dự báo hồi phục tuần ${f.recoveryWeek}` : 'chưa có nguồn trả nợ có ngày xác định',
  }
}
