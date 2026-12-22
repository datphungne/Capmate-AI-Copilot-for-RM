import type { Sme } from '../data/types'
import { factId, type FactStore } from './facts'
import type { Forecast, P08Result } from './types'

/**
 * P08 hard DO_NOT_BORROW: (GM - OpEx ratio) < -0.5 pp AND N > OpEx_mo.
 * P09 structural-loss audit: >= 20 negative weeks AND B(26) < 0.
 * `opexMonthly` and `forecast.N` in VND.
 */
export function evaluateP08(sme: Sme, opexMonthly: number, f: Forecast, store?: FactStore): P08Result {
  const marginGap = sme.gm - sme.oxr
  const triggered = marginGap < -0.005 && f.N > opexMonthly
  const structuralAudit = f.negWeeks >= 20 && f.b26 < 0
  const id = factId(sme.id, 'P08')
  if (store) {
    store.put(
      id,
      Math.round(marginGap * 10000) / 10000,
      'ratio',
      `Biên lãi gộp trừ chi phí vận hành (${(sme.gm * 100).toFixed(2)}% - ${(sme.oxr * 100).toFixed(2)}%)`,
      'Tier A',
      'P08: GM - OpEx < -0,5 điểm phần trăm VÀ N > OpEx_tháng',
    )
    store.put(factId(sme.id, 'P08', 'LOCK'), triggered ? 'DO_NOT_BORROW' : 'KHÔNG KHOÁ', 'text', 'Trạng thái khoá P08', 'Tier A')
    store.put(factId(sme.id, 'P09'), structuralAudit ? 'CẦN KIỂM TRA' : 'KHÔNG', 'text', 'P09: ≥ 20 tuần âm và B(26) < 0', 'Tier A')
  }
  return { triggered, marginGap, opexMonthly, need: f.N, factId: id, structuralAudit }
}
