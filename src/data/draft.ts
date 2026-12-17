import type { CaseAnalysis } from '../engine/analyze'
import { ensureAdvisoryNotice } from '../engine/wording'
import { vndShort } from '../engine/text'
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
    if (a.caseId === 'SME0007') {
      const levers = nonCreditLevers(a.sme)
      text += `\n\nĐòn bẩy phi tín dụng:\n${levers.map((l, i) => `${i + 1}. ${l.title}: ${l.description}`).join('\n')}`
    }
    return { text: ensureAdvisoryNotice(text), factIds: ids }
  }
  const f = a.forecast
  const ids = [f.factIds.N, f.factIds.minB]
  let text = `Nhu cầu vốn bổ sung ${vndShort(f.N)} [${f.factIds.N}], số dư thấp nhất ${vndShort(f.minB)} ở tuần ${f.minWeek} [${f.factIds.minB}]. ${a.decisionReason}`
  if (a.headline) {
    const parts = a.headline.components.map((c) => {
      const qId = `F-${a.caseId}-${c.productId}-Q`
      ids.push(qId)
      return `${c.productId} ${vndShort(c.q)} [${qId}]`
    })
    text += ` Phương án đề xuất: ${parts.join(' + ')}.`
  }
  return { text: ensureAdvisoryNotice(text), factIds: ids }
}
