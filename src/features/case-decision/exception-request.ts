import type { CaseAnalysis } from '@/engine'
import { fmtDate } from '@/engine/dates'
import { loanTerm } from '@/engine/loanTerm'
import { viDecimal } from '@/engine/text'
import { ADVISORY_NOTICE_TEXT, sanitizeWording } from '@/engine/wording'
import { formatVnd } from '@/lib/format'
import { clientRisks } from './client-risks'
import { vpbankLever } from './vpbank-lever'

const pct = (x: number): string => `${viDecimal(x * 100, 1)}%`
const share = (x: number): string => `${viDecimal(x * 100, 2)}%`
const lowerFirst = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1)

export const RM_TODO = '(RM bổ sung)'

export interface ExceptionSection {
  title: string
  lines: readonly string[]
}

export interface ExceptionRequest {
  productId: string
  /** What to settle with the client before asking anyone for a better price. */
  blockers: readonly string[]
  sections: readonly ExceptionSection[]
}

/**
 * Draft of a price-exception request for the closest VPBank option (case brief 6.3).
 * Null when VPBank already leads, or when price alone cannot put it first. Display only.
 */
export function exceptionRequest(a: CaseAnalysis, catalogueMinRate: number | undefined): ExceptionRequest | null {
  const lever = vpbankLever(a)
  const alt = a.vpbankAlt?.plan
  const top = a.ranking[0]
  const s = alt?.sizing
  if (!lever || !alt || !s || !top?.sizing || (lever.targetRate === null && lever.targetFee === null)) return null
  const { targetRate, targetFee } = lever
  const f = a.forecast

  const ask = [
    ...(targetRate !== null ? [`Giảm lãi từ ${pct(s.ratePct)} xuống ${pct(targetRate)}/năm. VPBank thu ít hơn khoảng ${formatVnd((s.q * (s.ratePct - targetRate) * s.useDays) / 365)}.`] : []),
    ...(targetFee !== null ? [`${targetRate !== null ? 'Hoặc giảm' : 'Giảm'} phí từ ${pct(s.feePct)} xuống ${pct(targetFee)}. VPBank thu ít hơn khoảng ${formatVnd(s.q * (s.feePct - targetFee))}.`] : []),
    ...(targetRate !== null && catalogueMinRate !== undefined && targetRate < catalogueMinRate
      ? [`Lưu ý: lãi ${pct(targetRate)} thấp hơn mức thấp nhất trong danh mục của gói này (${pct(catalogueMinRate)}).`]
      : []),
  ]
  const waitDays = f.slackDays === null ? null : f.slackDays - s.disbursementDays
  const need = [
    `Khách cần ${formatVnd(f.N)}${f.criticalDate ? ` trước ngày ${fmtDate(f.criticalDate)}` : ''}. Gói này cho vay được ${formatVnd(s.q)}.`,
    loanTerm(s, f).text,
    ...(waitDays === null ? [] : [waitDays > 0 ? `Cần có quyết định trong ${waitDays} ngày để tiền về kịp hạn trả.` : 'Không còn thời gian chờ quyết định trước hạn trả.']),
  ]
  return {
    productId: alt.productId,
    blockers: [...alt.stage1Notes, ...a.docs.missing.map((d) => `Còn thiếu ${lowerFirst(d)}`)],
    sections: [
      { title: 'Đề nghị', lines: ask },
      {
        title: 'Lý do',
        lines: [
          `${alt.productId} đang kém ${top.productId} của ${top.lender} ${viDecimal(Math.abs(a.vpbankAlt?.scoreDelta ?? 0), 2)} điểm.`,
          `Chi phí trên số vay: VPBank ${share(s.costPctOfQ)} (${formatVnd(s.cost)}), ${top.lender} ${share(top.sizing.costPctOfQ)} (${formatVnd(top.sizing.cost)}).`,
          `Thời gian có tiền: VPBank ${s.disbursementDays} ngày, ${top.lender} ${top.sizing.disbursementDays} ngày.`,
        ],
      },
      { title: 'Nhu cầu của khách', lines: need },
      { title: 'Nguồn trả nợ và rủi ro', lines: [`Nguồn trả: ${s.sourceLabel}.`, ...clientRisks(a).map((r) => r.text)] },
    ],
  }
}

/** Plain-text version for download. The RM's own words go through the same wording guardrail as client advice. */
export function exceptionRequestText(caseId: string, r: ExceptionRequest, rmNote: string): string {
  const note = sanitizeWording(rmNote.trim()) || RM_TODO
  const blocks: ExceptionSection[] = [
    ...(r.blockers.length > 0 ? [{ title: 'Cần làm rõ trước khi trình', lines: r.blockers }] : []),
    ...r.sections,
    { title: 'Lợi ích cho ngân hàng và lý do nên giữ khách', lines: [note] },
  ]
  return [
    'BẢN NHÁP: ĐỀ NGHỊ ƯU ĐÃI NGOẠI LỆ',
    `Hồ sơ ${caseId}, gói ${r.productId}`,
    ...blocks.flatMap((b, i) => ['', `${i + 1}. ${b.title}`, ...b.lines.map((l) => `- ${l}`)]),
    '',
    'Bản nháp để RM hoàn thiện. Cấp có thẩm quyền của VPBank quyết định.',
    ADVISORY_NOTICE_TEXT,
  ].join('\n')
}
