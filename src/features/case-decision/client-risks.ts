import type { CaseAnalysis } from '@/engine'
import type { Fact } from '@/engine/types'
import { formatVnd } from '@/lib/format'

export interface ClientRisk {
  id: 'cic' | 'overdue-ar'
  text: string
  /** Source of the figure in the text, when there is one. */
  fact: Fact | null
}

/** Client-level warnings for the RM. Display only: they never change N, eligibility or ranking. */
export function clientRisks(a: CaseAnalysis): ClientRisk[] {
  const overdue = a.facts.get(`F-${a.sme.id}-AR-OVERDUE`) ?? null
  return [
    ...(a.sme.cic === 2 ? [{ id: 'cic' as const, text: 'Khách đang ở nhóm nợ 2 (CIC), nên chi phí vay dự kiến cao hơn nhóm 1.', fact: null }] : []),
    ...(overdue && Number(overdue.value) > 0
      ? [{ id: 'overdue-ar' as const, text: `Có ${formatVnd(Number(overdue.value), { compact: true })} công nợ đã quá hạn chưa thu được. Số này không tính vào nguồn trả nợ.`, fact: overdue }]
      : []),
  ]
}
