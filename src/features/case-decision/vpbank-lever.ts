import { REV_UNSECURED_CAP, type CaseAnalysis } from '@/engine'
import { viDecimal } from '@/engine/text'

/** Targets are rounded down to 0.1 percentage points, so reaching one is always enough. */
const STEP = 0.001
const floorToStep = (x: number): number => Math.floor(x / STEP + 1e-9) * STEP
const pct = (x: number): string => `${viDecimal(x * 100, 1)}%`

export interface VpbankLever {
  /** Yearly rate that puts the VPBank option first when everything else stays the same. */
  targetRate: number | null
  /** One-off fee that does the same, at today's rate. */
  targetFee: number | null
  /** Share of the need the VPBank option covers today. */
  cover: number
}

/**
 * Case brief 6.3: what would make the closest VPBank option the better choice.
 * Solved from the same score formula (C = 1 - 10 x cost ratio). Display only: it never changes the ranking.
 */
export function vpbankLever(a: Pick<CaseAnalysis, 'vpbankAlt' | 'ranking' | 'weights'>): VpbankLever | null {
  const alt = a.vpbankAlt?.plan
  const top = a.ranking[0]
  if (!alt?.sizing || !alt.score || !top?.score) return null
  const w = a.weights
  const [s, t] = [alt.score, top.score]
  const otherGap = w.T * (t.T - s.T) + w.R * (t.R - s.R) + w.E * (t.E - s.E)
  const costRatio = (1 - (t.C + otherGap / w.C)) / 10
  const { ratePct, feePct, useDays, cover } = alt.sizing
  const rate = floorToStep(((costRatio - feePct) * 365) / useDays)
  const fee = floorToStep(costRatio - (ratePct * useDays) / 365)
  return {
    targetRate: rate > 0 && rate < ratePct ? rate : null,
    targetFee: fee >= 0 && fee < feePct ? fee : null,
    cover,
  }
}

/** One line per thing the RM can work on; empty when price alone cannot do it and the amount is enough. */
export function vpbankLeverLines(a: Pick<CaseAnalysis, 'vpbankAlt' | 'ranking' | 'weights'>): string[] {
  const lever = vpbankLever(a)
  const sizing = a.vpbankAlt?.plan?.sizing
  if (!lever || !sizing) return []
  const options = [
    ...(lever.targetRate !== null ? [`giảm lãi từ ${pct(sizing.ratePct)} xuống ${pct(lever.targetRate)}/năm`] : []),
    ...(lever.targetFee !== null ? [`giảm phí từ ${pct(sizing.feePct)} xuống ${pct(lever.targetFee)}`] : []),
  ]
  return [
    ...(options.length > 0 ? [`Để lên hạng 1: ${options.join(', hoặc ')}. Mức ưu đãi này cần VPBank duyệt.`] : []),
    ...(lever.cover < 1
      ? [
          `Hiện mới đủ ${Math.floor(lever.cover * 100)}% số cần. ${
            sizing.capacity <= REV_UNSECURED_CAP ? 'Muốn vay nhiều hơn, khách cần thêm tài sản hoặc hàng tồn làm bảo đảm.' : 'Gói này đã chạm mức cho vay tối đa.'
          }`,
        ]
      : []),
  ]
}
