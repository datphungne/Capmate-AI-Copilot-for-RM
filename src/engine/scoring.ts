import type { RegimeId, Weights } from './types'
import { clip } from './units'

export const WEIGHT_FLOOR = 0.1

export const REGIMES: Readonly<Record<RegimeId, { label: string; labelVi: string; weights: Weights; trigger: string }>> = {
  STANDARD: {
    label: 'Standard',
    labelVi: 'Tiêu chuẩn',
    weights: { C: 0.4, T: 0.25, R: 0.2, E: 0.15 },
    trigger: 'Slack > 14 ngày và hồ sơ cốt lõi sẵn sàng (thiếu 0-1 giấy tờ)',
  },
  URGENT: {
    label: 'Urgent',
    labelVi: 'Khẩn cấp',
    weights: { C: 0.2, T: 0.45, R: 0.2, E: 0.15 },
    trigger: 'Slack ≤ 14 ngày hoặc khoản phải trả quan trọng sắp đến hạn',
  },
  DOC_CONSTRAINED: {
    label: 'Doc-Constrained',
    labelVi: 'Thiếu hồ sơ',
    weights: { C: 0.3, T: 0.2, R: 0.2, E: 0.3 },
    trigger: 'Hộ kinh doanh, hoặc thiếu từ 2 giấy tờ Thông tư 39 trở lên',
  },
}

/** Deterministic regime selection (BRD 5.4). Urgent wins over Doc-Constrained. */
export function selectRegime(args: {
  slackDays: number | null
  firstNegWeek: number | null
  missingDocs: number
  hkd: boolean
}): RegimeId {
  const imminent = args.firstNegWeek === 1 && args.slackDays !== null
  if ((args.slackDays !== null && args.slackDays <= 14) || imminent) return 'URGENT'
  if (args.hkd || args.missingDocs >= 2) return 'DOC_CONSTRAINED'
  return 'STANDARD'
}

/** Enforce weights >= 0.10 and sum = 1.00 (Risk-Policy Floor). Excess above the floors is scaled proportionally. */
export function normalizeWeights(w: Weights): Weights {
  const keys = ['C', 'T', 'R', 'E'] as const
  const floored = keys.map((k) => Math.max(WEIGHT_FLOOR, Number.isFinite(w[k]) ? w[k] : 0))
  const excess = floored.map((x) => x - WEIGHT_FLOOR)
  const totalExcess = excess.reduce((a, b) => a + b, 0)
  const room = 1 - WEIGHT_FLOOR * keys.length
  const scaled = excess.map((x) => (totalExcess > 0 ? (x / totalExcess) * room : room / keys.length))
  const r = scaled.map((x) => Math.round((x + WEIGHT_FLOOR) * 10000) / 10000)
  // push rounding residue into the largest weight so the sum is exactly 1
  const diff = Math.round((1 - r.reduce((a, b) => a + b, 0)) * 10000) / 10000
  let maxI = 0
  r.forEach((x, i) => {
    if (x > (r[maxI] ?? 0)) maxI = i
  })
  r[maxI] = Math.round(((r[maxI] ?? 0) + diff) * 10000) / 10000
  return { C: r[0] ?? 0.25, T: r[1] ?? 0.25, R: r[2] ?? 0.25, E: r[3] ?? 0.25 }
}

export interface ScoreInputs {
  cost: number
  q: number
  slackDays: number | null
  settlementDays: number
  freeCash: number
  debtServiceMonthly: number
  verifiedDocs: number
  totalDocs: number
}

/**
 * Stage-2 components, each in [0,1] (BRD 5.4):
 *  C = clip(1 - cost / (0.10 q)); T = clip((slack - settlement) / 7); R = clip(free_cash / (1.25 × debt_service)); E = verified / total docs.
 * Free cash is B(26) before the plan (floored at 0); debt service per month is the interest-only proxy debt × contracted rate / 12.
 */
export function scoreComponents(i: ScoreInputs): { C: number; T: number; R: number; E: number } {
  const C = i.q > 0 ? clip(1 - i.cost / (0.1 * i.q), 0, 1) : 0
  const T = i.slackDays === null ? 1 : clip((i.slackDays - i.settlementDays) / 7, 0, 1)
  const R = i.debtServiceMonthly <= 0 ? 1 : clip(Math.max(0, i.freeCash) / (1.25 * i.debtServiceMonthly), 0, 1)
  const E = i.totalDocs > 0 ? clip(i.verifiedDocs / i.totalDocs, 0, 1) : 0
  return { C, T, R, E }
}

export function weightedScore(c: { C: number; T: number; R: number; E: number }, w: Weights): number {
  return Math.round(100 * (w.C * c.C + w.T * c.T + w.R * c.R + w.E * c.E) * 100) / 100
}
