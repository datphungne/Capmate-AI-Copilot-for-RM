import { nonCreditLevers } from '../data/cases'
import { EXISTING_LIMIT_IDS, whatIf, type CaseAnalysis } from './analyze'
import { weekEnd, weekStart } from './dates'
import { repaymentInflow } from './repaymentInflow'
import { viDecimal, vndShort } from './text'
import { turnaroundPlan, turnaroundText } from './turnaround'
import { toVnd } from './units'
import { containsBlockedPhrase, ensureAdvisoryNotice } from './wording'

/**
 * The RM's assistant inside a case. Deterministic, like the customer assistant: words come from templates and
 * every figure is read from the Fact Store and cited as `[F-...]`, so the RM can open its source.
 * It never changes the draft by itself: a rewrite is returned as a proposal the RM has to apply, edit and sign.
 */
export type RmIntent =
  | 'consent_blocked'
  | 'cross_tenant_blocked'
  | 'no_promise'
  | 'do_not_borrow'
  | 'call_brief'
  | 'why_plan'
  | 'vpbank_answer'
  | 'what_if'
  | 'documents'
  | 'rewrite_draft'
  | 'general'

export interface RmAssistantContext {
  token: string
  analysis: CaseAnalysis
  consentActive: boolean
}

export interface RmAssistantReply {
  intent: RmIntent
  /** figures carry their fact id inline: "3,8 tỷ [F-SME0001-N]" */
  text: string
  /** proposed text for the customer; only the RM can put it into the draft */
  draft: string | null
}

export const RM_QUICK_ASKS = {
  brief: 'Tóm tắt khách này để tôi gọi điện',
  why: 'Vì sao phương án này đứng đầu?',
  vpbank: 'Khách hỏi sao không vay VPBank thì trả lời thế nào?',
  late: 'Nếu khách của họ trả chậm 2 tuần thì sao?',
  rewrite: 'Viết lại bản tư vấn ngắn và dễ hiểu hơn',
  levers: 'Khách nên làm gì trước khi nghĩ tới vay?',
} as const

export function rmQuickAsks(a: CaseAnalysis): readonly string[] {
  const q = RM_QUICK_ASKS
  if (a.p08.triggered) return [q.brief, q.levers, q.late, q.rewrite]
  return a.vpbankAlt?.plan ? [q.brief, q.why, q.vpbank, q.late, q.rewrite] : [q.brief, q.why, q.late, q.rewrite]
}

function dateVi(iso: string): string {
  return iso.split('-').reverse().join('/')
}

function rangeVi(week: number): string {
  const [, m1 = '', d1 = ''] = weekStart(week).split('-')
  const [, m2 = '', d2 = ''] = weekEnd(week).split('-')
  return m1 === m2 ? `${d1}–${d2}/${m2}` : `${d1}/${m1}–${d2}/${m2}`
}

/** "3,83 tỷ [F-...]" using the first candidate fact that really holds this value; null when none does. */
function cite(a: CaseAnalysis, value: number, candidates: readonly string[]): string | null {
  const id = candidates.find((c) => {
    const v = a.facts.get(c)?.value
    return typeof v === 'number' && Math.abs(v - value) < 1
  })
  return id ? `${vndShort(value)} [${id}]` : null
}

function need(a: CaseAnalysis): string {
  return `${vndShort(a.forecast.N)} [${a.forecast.factIds.N}]`
}

function deadline(a: CaseAnalysis): string {
  const { criticalDate } = a.forecast
  if (!criticalDate) return ''
  const id = `F-${a.caseId}-CRIT`
  return ` trước ngày ${dateVi(criticalDate)}${a.facts.has(id) ? ` [${id}]` : ''}`
}

function headlineSteps(a: CaseAnalysis): string[] {
  return (a.headline?.components ?? []).map((c) => {
    const plan = a.products.find((p) => p.productId === c.productId)
    const amount = cite(a, c.q, [`F-${a.caseId}-HEAD-QNET`, `F-${a.caseId}-${c.productId}-Q`, `F-${a.caseId}-HEAD-Q`])
    if (EXISTING_LIMIT_IDS.includes(c.productId)) return `Dùng ${amount ?? 'phần'} còn trống trong hạn mức đang có.`
    const repay = plan?.sizing?.datedRepayment
    return `Vay ${amount ?? 'phần còn thiếu'} theo sản phẩm "${plan?.name ?? c.productId}" của ${plan?.lender ?? 'ngân hàng'}.${repay ? ` Trả nợ khi thu tiền ngày ${dateVi(repay.date)}.` : ''}`
  })
}

function numbered(lines: readonly string[]): string {
  return lines.map((l, i) => `${i + 1}. ${l}`).join('\n')
}

function levers(a: CaseAnalysis): string[] {
  return nonCreditLevers(a.sme).map((l) => `${l.title}: ${l.description}`)
}

/** The loss the levers leave open and the steps that cannot wait; empty unless the client is loss-making. */
function afterLevers(a: CaseAnalysis): string {
  const plan = turnaroundPlan(a)
  return plan ? `\n\n${turnaroundText(plan, true)}` : ''
}

function callBrief(a: CaseAnalysis): RmAssistantReply {
  const f = a.forecast
  if (f.N <= 0) return { intent: 'call_brief', draft: null, text: 'Khách này đủ tiền trong 26 tuần tới, chưa cần vay. Cuộc gọi nên xoay quanh việc giữ hạn mức dự phòng và gửi phần tiền dư.' }
  const points = [
    `Tình hình: tuần ${rangeVi(f.firstNegWeek ?? f.minWeek)} bắt đầu thiếu tiền. Cần ${need(a)}${deadline(a)}.`,
    a.p08.triggered
      ? 'Nguyên nhân: chi phí đang cao hơn lãi gộp, nên vay thêm chỉ để bù lỗ.'
      : 'Nguyên nhân: tiền phải trả đến trước tiền thu về. Khách vẫn làm ăn có lãi.',
    a.p08.triggered
      ? 'Nên nói: chưa nên vay lúc này. Bàn với khách về giá bán, chi phí và công nợ trước.'
      : `Nên nói: có ${a.headline?.components.length ?? a.ranking.length} khoản có thể dùng, và hỏi khách xem có xin nhà cung cấp trả chậm được không.`,
  ]
  return { intent: 'call_brief', draft: null, text: `Ba ý chính cho cuộc gọi:\n${numbered(points)}` }
}

function whyPlan(a: CaseAnalysis): RmAssistantReply {
  const [top, second] = a.ranking
  if (!top?.score || !top.sizing) return { intent: 'why_plan', draft: null, text: `Chưa có phương án vay nào xếp hạng được. ${a.decisionReason}` }
  const id = (s: string) => `F-${a.caseId}-${top.productId}-${s}`
  const lines = [
    top.sizing.cover >= 1 ? `Vay được ${vndShort(top.sizing.q)} [${id('Q')}], đủ toàn bộ số cần.` : `Vay được ${vndShort(top.sizing.q)} [${id('Q')}], đủ ${viDecimal(top.sizing.cover * 100, 0)}% số cần.`,
    `Tiền về sau ${top.sizing.disbursementDays} ngày${top.late ? ', trễ hạn trả.' : ', kịp hạn trả.'}`,
    top.sizing.datedRepayment ? `Có nguồn trả nợ rõ ràng: ${top.sizing.datedRepayment.label}.` : (repaymentInflow(a)?.cited ?? 'Nguồn trả nợ chưa có ngày cụ thể, cần hỏi thêm khách.'),
  ]
  const gap = second?.score ? `\nPhương án thứ hai là "${second.name}" của ${second.lender}, kém ${viDecimal(top.score.score - second.score.score, 2)} điểm.` : ''
  return { intent: 'why_plan', draft: null, text: `"${top.name}" của ${top.lender} đứng đầu với ${viDecimal(top.score.score, 2)} điểm [${id('SCORE')}] vì:\n${numbered(lines)}${gap}` }
}

function vpbankAnswer(a: CaseAnalysis): RmAssistantReply {
  const alt = a.vpbankAlt?.plan
  if (!alt?.sizing) return { intent: 'vpbank_answer', draft: null, text: a.ranking[0]?.isVpbank ? 'Phương án đứng đầu chính là của VPBank rồi.' : 'Lúc này chưa có sản phẩm VPBank nào đủ điều kiện cho khách này.' }
  const id = `F-${a.caseId}-${alt.productId}-Q`
  const short = alt.sizing.q < a.forecast.N
  return {
    intent: 'vpbank_answer',
    draft: null,
    text: [
      `VPBank có "${alt.name}", cho vay tới ${vndShort(alt.sizing.q)} [${id}]${short ? `, chưa đủ ${need(a)} khách cần` : ''}.`,
      'Gợi ý cách nói với khách:',
      short
        ? `"Bên em có thể lo một phần, tiền về sau ${alt.sizing.disbursementDays} ngày. Muốn vay đủ bên em thì mình cần thêm tài sản hoặc hàng tồn làm bảo đảm. Em gửi cả hai cách để anh chị so sánh."`
        : `"Bên em cũng lo được, tiền về sau ${alt.sizing.disbursementDays} ngày. Em gửi cả hai cách để anh chị so sánh."`,
    ].join('\n'),
  }
}

function lateCustomers(a: CaseAnalysis, q: string): RmAssistantReply {
  const weeks = Math.min(12, Math.max(1, Number(/(\d+)\s*tuần/i.exec(q)?.[1] ?? 2)))
  const sim = whatIf(a.sme, { ...a.deltas, inflowShiftWeeks: weeks }).forecast
  const more = sim.N - a.forecast.N
  return {
    intent: 'what_if',
    draft: null,
    text: [
      `Nếu tiền về chậm ${weeks} tuần, khách cần ${vndShort(sim.N)}${more > 0 ? `, nhiều hơn bây giờ ${vndShort(more)}` : ''}. Hiện tại là ${need(a)}.`,
      sim.minB < 0 ? `Hụt nhất là tuần ${rangeVi(sim.minWeek)}, thiếu ${vndShort(-sim.minB)}.` : `Tuần ít tiền nhất là ${rangeVi(sim.minWeek)}, vẫn còn ${vndShort(sim.minB)}.`,
      'Đây là tính thử, số liệu thật của khách vẫn giữ nguyên.',
    ].join('\n'),
  }
}

function rewriteDraft(a: CaseAnalysis): RmAssistantReply {
  const f = a.forecast
  let body: string
  if (a.p08.triggered) {
    body = `Chào anh/chị,\n\nLúc này công ty chưa nên vay thêm, vì chi phí đang cao hơn lãi gộp. Vay thêm chỉ để bù lỗ.\n\nMấy việc nên làm trước:\n${numbered(levers(a))}${afterLevers(a)}`
  } else if (f.N <= 0) {
    body = 'Chào anh/chị,\n\n26 tuần tới công ty đủ tiền chi, chưa cần vay thêm.'
  } else {
    const steps = headlineSteps(a)
    const repay = repaymentInflow(a)
    const filing = a.facts.get(`F-${a.caseId}-FILEBY`)
    const fileBy = filing ? `\n\nAnh/chị gửi hồ sơ giúp em trước ngày ${filing.value} [${filing.id}] để kịp hạn.` : ''
    body = `Chào anh/chị,\n\nTuần ${rangeVi(f.firstNegWeek ?? f.minWeek)}, công ty có thể thiếu tiền trả nhà cung cấp. Cần chuẩn bị ${need(a)}${deadline(a)}.${steps.length > 0 ? `\n\nCách làm em đề xuất:\n${numbered(steps)}` : ''}${repay ? `\n\n${repay.cited}` : ''}${fileBy}`
  }
  return { intent: 'rewrite_draft', text: 'Tôi viết lại ngắn hơn, số liệu giữ nguyên. Bạn xem rồi sửa thêm theo ý mình nhé.', draft: ensureAdvisoryNotice(body) }
}

function documents(a: CaseAnalysis): RmAssistantReply {
  const { missing, verified, total } = a.docs
  return {
    intent: 'documents',
    draft: null,
    text: missing.length === 0 ? `Giấy tờ chính đã đủ ${verified}/${total}. Không cần xin khách thêm.` : `Đã có ${verified}/${total}. Còn thiếu, cần xin khách:\n${numbered(missing)}`,
  }
}

function mentionsOtherCase(q: string, ctx: RmAssistantContext): boolean {
  const ids = q.toUpperCase().match(/\bSME\d{4}\b|\bBIZ_[0-9A-F]{4}\b/g) ?? []
  return ids.some((m) => m !== ctx.analysis.caseId.toUpperCase() && m !== ctx.token.toUpperCase())
}

export function replyToRm(question: string, ctx: RmAssistantContext): RmAssistantReply {
  const q = question.trim()
  const a = ctx.analysis
  if (!ctx.consentActive) return { intent: 'consent_blocked', draft: null, text: 'Khách chưa đồng ý chia sẻ đủ dữ liệu, nên tôi chưa xem được số liệu. Bạn mời khách bật chia sẻ trước nhé.' }
  if (mentionsOtherCase(q, ctx)) return { intent: 'cross_tenant_blocked', draft: null, text: 'Ở đây tôi chỉ xem được hồ sơ đang mở. Bạn mở hồ sơ kia rồi hỏi tôi nhé.' }
  if (containsBlockedPhrase(q) || /cam kết.*(vay|giải ngân)|hứa.*(vay|duyệt)|chắc chắn.*(vay|duyệt)/i.test(q))
    return { intent: 'no_promise', draft: null, text: 'Tôi không viết lời hứa cho vay được. Việc duyệt vay do bộ phận thẩm định quyết định, bản tư vấn chỉ nên nói "đề xuất".' }
  if (/viết lại|soạn|ngắn (gọn|hơn)|dễ hiểu|sửa (lại )?bản/i.test(q)) return rewriteDraft(a)
  if (/chậm|nếu\b|giả sử/i.test(q)) return lateCustomers(a, q)
  if (/giấy tờ|hồ sơ.*thiếu|chứng từ/i.test(q)) return documents(a)
  if (/tóm tắt|gọi điện|cuộc gọi/i.test(q)) return callBrief(a)
  if (a.p08.triggered || /không cần vay|trước khi (nghĩ|vay)|khỏi vay/i.test(q)) {
    const list = levers(a)
    const lead = a.p08.triggered ? 'Khách này chưa nên vay, vì chi phí đang cao hơn lãi gộp.' : 'Trước khi vay, khách có thể thử:'
    const overdue = toVnd(a.sme.od.a) > 0 ? ['Thu sớm các khoản khách nợ quá hạn.'] : []
    const items = a.p08.triggered && list.length > 0 ? list : [...overdue, 'Xin nhà cung cấp cho trả chậm 2–3 tuần.', 'Hỏi chủ doanh nghiệp có góp thêm vốn được không.']
    return { intent: a.p08.triggered ? 'do_not_borrow' : 'general', draft: null, text: `${lead}${a.p08.triggered ? ' Nên bàn trước:' : ''}\n${numbered(items)}${afterLevers(a)}` }
  }
  if (/vpbank/i.test(q)) return vpbankAnswer(a)
  if (/vì sao|tại sao|đứng đầu|phương án|xếp hạng|gói nào/i.test(q)) return whyPlan(a)
  return { intent: 'general', draft: null, text: 'Tôi giúp được các việc: tóm tắt khách để gọi điện, giải thích phương án, tính thử khi tiền về chậm, xem giấy tờ còn thiếu và viết lại bản tư vấn. Bạn hỏi cụ thể hơn nhé.' }
}

