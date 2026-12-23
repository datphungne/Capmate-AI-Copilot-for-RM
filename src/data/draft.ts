import type { CaseAnalysis } from '../engine/analyze'
import { ensureAdvisoryNotice } from '../engine/wording'
import { repaymentInflow } from '../engine/repaymentInflow'
import { vndShort } from '../engine/text'
import { turnaroundFactIds, turnaroundPlan, turnaroundText } from '../engine/turnaround'
import { CASES, isDemoCase, nonCreditLevers } from './cases'

export interface DraftContent {
  text: string
  /** fact ids cited by the draft (every number is bound to one) */
  factIds: readonly string[]
}

/**
 * Deterministic draft assembly: words come from templates, every number from the Fact Store (BRD principle 4).
 * Demo cases use the curated headline; other cases get a generic template from the analysis.
 */
export function buildDraft(a: CaseAnalysis): DraftContent {
  if (isDemoCase(a.caseId)) {
    const c = CASES[a.caseId]
    const ids: string[] = []
    let text = c.headline
      .map((s) => {
        if (s.factId) ids.push(s.factId)
        return s.factId ? `${s.text} [${s.factId}]` : s.text
      })
      .join('')
    const repay = a.caseId === 'SME0009' ? repaymentInflow(a) : null
    if (repay) {
      text += `\n\n${repay.cited}`
      ids.push(repay.factId)
    }
    if (a.caseId === 'SME0007') {
      const levers = nonCreditLevers(a.sme)
      text += `\n\nViệc nên làm trước:\n${levers.map((l, i) => `${i + 1}. ${l.title}: ${l.description}`).join('\n')}`
      const plan = turnaroundPlan(a)
      if (plan) {
        text += `\n\n${turnaroundText(plan, true)}`
        ids.push(...turnaroundFactIds(plan))
      }
    }
    return { text: ensureAdvisoryNotice(text), factIds: ids }
  }
  const f = a.forecast
  const ids = [f.factIds.N, f.factIds.minB]
  let text = `Cần thêm ${vndShort(f.N)} [${f.factIds.N}]. Số dư thấp nhất ${vndShort(f.minB)} [${f.factIds.minB}] ở tuần ${f.minWeek}. ${a.decisionReason}`
  if (a.headline) {
    const parts = a.headline.components.map((c) => {
      // the main loan is net of the limit already held, so it cites the net fact, not the gross ranking one
      const net = `F-${a.caseId}-HEAD-QNET`
      const qId = a.facts.get(net)?.value === c.q ? net : `F-${a.caseId}-${c.productId}-Q`
      ids.push(qId)
      return `${c.productId} ${vndShort(c.q)} [${qId}]`
    })
    text += ` Phương án: ${parts.join(' + ')}.`
  }
  return { text: ensureAdvisoryNotice(text), factIds: ids }
}
