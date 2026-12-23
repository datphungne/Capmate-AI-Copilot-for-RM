import type { CaseAnalysis } from './analyze'
import { weekEnd } from './dates'
import { factId, type FactStore } from './facts'
import { vndShort } from './text'
import { weekRange } from './turnaround'
import type { Forecast } from './types'

/** A week counts as a repayment source only when it brings in at least twice the week before. */
const SPIKE_RATIO = 2

/** Register the large forecast inflow that brings the balance back to safety, when there is one. */
export function registerRepaymentInflow(caseId: string, f: Forecast, inflows: readonly number[], store: FactStore): void {
  const week = f.recoveryWeek
  if (week === null || week < 2) return
  const amount = inflows[week - 1] ?? 0
  if (amount < SPIKE_RATIO * (inflows[week - 2] ?? 0)) return
  store.put(factId(caseId, 'REPAY', 'INFLOW'), Math.round(amount), 'VND', `Tiền vào dự báo tuần ${week} (${weekWithYear(week)})`, 'Tier A', `tiền vào(${week}) trong dự báo 26 tuần, tuần số dư trở lại mức an toàn`)
}

function weekWithYear(week: number): string {
  return `${weekRange(week)}/${weekEnd(week).slice(0, 4)}`
}

export interface RepaymentInflow {
  factId: string
  text: string
  /** same sentence with the fact id the RM can open */
  cited: string
}

/**
 * Where the repayment is expected to come from when the main loan has no dated document behind it.
 * Null when there is a dated source, or no single forecast inflow stands out.
 */
export function repaymentInflow(a: CaseAnalysis): RepaymentInflow | null {
  const main = a.headline?.components.map((c) => a.products.find((p) => p.productId === c.productId)).find((p) => p?.role === 'PRIMARY')
  const fact = a.facts.get(factId(a.caseId, 'REPAY', 'INFLOW'))
  const week = a.forecast.recoveryWeek
  if (!main?.sizing || main.sizing.datedRepayment || !fact || week === null) return null
  const say = (ref: string) =>
    `Nguồn trả dự kiến: khoản thu ${vndShort(Number(fact.value))}${ref} trong tuần ${weekWithYear(week)} theo dự báo. Khoản này chưa gắn với hoá đơn hay hợp đồng nào, nên cần khách gửi chứng từ và ngày thu.`
  return { factId: fact.id, text: say(''), cited: say(` [${fact.id}]`) }
}
