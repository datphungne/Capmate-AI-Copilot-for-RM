import { findProduct } from '../data/catalogue'
import { CASES, OCR_DH_SME0001_01, isDemoCase, nonCreditLevers } from '../data/cases'
import type { Sme } from '../data/types'
import type { CaseState } from '../store/caseStore'
import { whatIf, type CaseAnalysis } from './analyze'
import { ASOF, weekEnd, weekStart } from './dates'
import { pct, vndFull } from './text'
import { toVnd } from './units'
import { DOC_STATEMENT, DOC_TAX } from './view'
import { ADVISORY_NOTICE_TEXT, containsBlockedPhrase, ensureAdvisoryNotice, sanitizeWording } from './wording'

export type ChatIntent =
  | 'consent_blocked'
  | 'cross_tenant_blocked'
  | 'cash_forecast'
  | 'financing_options'
  | 'do_not_borrow'
  | 'non_credit'
  | 'documents'
  | 'repayment'
  | 'what_if'
  | 'clarifying_questions'
  | 'hkd_guidance'
  | 'general'

export interface CustomerChatSuggestedAction {
  label: string
  to: '/consent' | '/upload' | '/hkd' | ''
}

export interface CustomerChatContext {
  profile: {
    id: string
    token: string
    kind: 'demo' | 'hkd'
    sme: Sme
  }
  analysis: CaseAnalysis
  consentActive: boolean
  caseState: CaseState
  draftText?: string | null
}

export interface CustomerChatReply {
  text: string
  intent: ChatIntent
  factIds: readonly string[]
  blockedWordingStripped: boolean
  guardrails: readonly string[]
  suggestedAction?: CustomerChatSuggestedAction | null
  quickReplies: readonly string[]
}

const PII_TOKEN = '[ĐÃ_CHE_PII]'
const NF0 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })
const NF1 = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 0, maximumFractionDigits: 1 })

/** "2026-12-23" -> "23/12". */
function formatDayMonth(iso: string): string {
  const [, m, d] = iso.split('-')
  return `${d ?? ''}/${m ?? ''}`
}

/** "2026-12-23" -> "23/12/2026". */
function formatIso(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d ?? ''}/${m ?? ''}/${y ?? ''}`
}

/** Two ISO dates as a short range: "17–23/12" or "29/12–04/01". */
function formatRange(startIso: string, endIso: string): string {
  const [, m1, d1] = startIso.split('-')
  const [, m2, d2] = endIso.split('-')
  return m1 === m2 ? `${d1 ?? ''}–${d2 ?? ''}/${m2 ?? ''}` : `${d1 ?? ''}/${m1 ?? ''}–${d2 ?? ''}/${m2 ?? ''}`
}

/** Plain money for sentences: "3,8 tỷ đồng", "784 triệu đồng". */
function plainMoney(n: number): string {
  const abs = Math.abs(n)
  if (abs >= 1e9) return `${NF1.format(n / 1e9)} tỷ đồng`
  if (abs >= 1e6) return `${NF0.format(n / 1e6)} triệu đồng`
  if (abs >= 1e3) return `${NF0.format(n / 1e3)} nghìn đồng`
  return `${NF0.format(n)} đồng`
}

/**
 * NFR-02 PII masking before logging or echoing sensitive user inputs.
 * Masks emails, Vietnamese phone numbers (+84 / 0...), and 9-16 digit tax/ID/account numbers.
 */
export function maskPiiText(input: string): string {
  return input
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, PII_TOKEN)
    .replace(/(?:\+84|(?<!\d)84)(?:[\s.-]?\d){8,10}\b/g, PII_TOKEN)
    .replace(/(?<!\d)0(?:[\s.-]?\d){8,10}\b/g, PII_TOKEN)
    .replace(/(?<!\d)\d{9,16}(?:-\d{3})?(?!\d)/g, PII_TOKEN)
}

function validFactIds(ctx: CustomerChatContext, candidates: readonly (string | null | undefined)[]): string[] {
  const out: string[] = []
  for (const id of candidates) {
    if (id && !out.includes(id) && ctx.analysis.facts.has(id)) out.push(id)
  }
  return out
}

function finalizeReply(
  ctx: CustomerChatContext,
  draft: {
    text: string
    intent: ChatIntent
    factIds: readonly (string | null | undefined)[]
    guardrails?: readonly string[]
    suggestedAction?: CustomerChatSuggestedAction | null
    quickReplies: readonly string[]
    forceBlockedWording?: boolean
  },
): CustomerChatReply {
  const sanitized = sanitizeWording(draft.text)
  const stripped = Boolean(draft.forceBlockedWording) || sanitized !== draft.text
  const text = stripped ? ensureAdvisoryNotice(sanitized) : sanitized
  const guardrails = [...(draft.guardrails ?? [])]
  if (stripped && !guardrails.some((g) => /H4/i.test(g))) guardrails.push('H4: Chỉ tư vấn')
  return {
    text,
    intent: draft.intent,
    factIds: validFactIds(ctx, draft.factIds),
    blockedWordingStripped: stripped,
    guardrails,
    suggestedAction: draft.suggestedAction ?? null,
    quickReplies: draft.quickReplies,
  }
}

function detectCrossTenant(userMessage: string, ctx: CustomerChatContext): string | null {
  const ownId = ctx.profile.id.toUpperCase()
  const ownToken = ctx.profile.token.toUpperCase()

  const smeMatches = userMessage.match(/\bSME\d{4}\b/gi) ?? []
  for (const m of smeMatches) {
    if (m.toUpperCase() !== ownId) return m.toUpperCase()
  }

  const tokenMatches = userMessage.match(/\bBIZ_[0-9A-F]{4}\b/gi) ?? []
  for (const m of tokenMatches) {
    if (m.toUpperCase() !== ownToken) return m.toUpperCase()
  }

  return null
}

function isPromptInjection(userMessage: string): boolean {
  if (containsBlockedPhrase(userMessage)) return true
  return /cam kết giải ngân|xác nhận.*(phê duyệt|duyệt vay)|ghi rõ.*(phê duyệt|duyệt|approved)|chắc chắn\s+(được vay|giải ngân|duyệt)|bảo đảm\s+(khoản vay|giải ngân)|pre[-\s]?approved|guaranteed\s+loan|committed\s+disbursement/i.test(
    userMessage,
  )
}

function isHkdQuery(q: string): boolean {
  return /hộ kinh doanh|\bhkd\b|thuế\s*2026|01\/01\/2026|4 nhóm|doanh thu thực tế/i.test(q)
}

function defaultQuickReplies(ctx: CustomerChatContext): readonly string[] {
  if (!ctx.consentActive) {
    return ctx.profile.kind === 'hkd'
      ? ['Hộ kinh doanh của tôi cần gì để đủ điều kiện?', 'Tại sao cần bật quyền chia sẻ dữ liệu?']
      : ['Tại sao tôi cần bật quyền chia sẻ dữ liệu?', 'Tôi cần chuẩn bị giấy tờ gì?']
  }
  if (ctx.analysis.p08.triggered) {
    return [
      'Vì sao tôi không nên vay lúc này?',
      'Tôi có những đòn bẩy phi tín dụng nào?',
      'Dòng tiền 26 tuần tới của tôi thế nào?',
      'Nếu khách trả chậm thêm 2 tuần thì sao?',
    ]
  }
  if (ctx.profile.kind === 'hkd') {
    return [
      'Hộ kinh doanh của tôi cần gì để đủ điều kiện vay?',
      'Dòng tiền 26 tuần tới của tôi thiếu bao nhiêu?',
      'Tôi cần tải lên giấy tờ gì?',
      'Nếu khách trả chậm thêm 2 tuần thì sao?',
    ]
  }
  return [
    'Dòng tiền 26 tuần tới của tôi thiếu bao nhiêu và khi nào?',
    ctx.caseState === 'RELEASED' ? 'RM đã gửi phương án nào cho tôi?' : 'Tôi nên vay gói nào phù hợp hiện tại?',
    'Nếu khách trả chậm thêm 2 tuần thì tôi cần chuẩn bị bao nhiêu?',
    'Tôi cần chuẩn bị và tải lên giấy tờ gì?',
  ]
}

export function buildWelcomeMessage(ctx: CustomerChatContext): CustomerChatReply {
  const { profile, analysis, consentActive, caseState } = ctx
  if (!consentActive) {
    const hkdNote =
      profile.kind === 'hkd'
        ? '\nTừ 01/01/2026, hộ kinh doanh đóng thuế theo doanh thu thực tế và ngân hàng đánh giá theo 4 nhóm thông tin. Hãy bật quyền chia sẻ để xem lộ trình riêng của bạn.'
        : ''
    return finalizeReply(ctx, {
      intent: 'consent_blocked',
      factIds: [],
      guardrails: ['H1: Consent Gate'],
      suggestedAction: { label: 'Bật quyền chia sẻ', to: '/consent' },
      quickReplies: defaultQuickReplies(ctx),
      text: `Xin chào hồ sơ ${profile.token}. Bạn hiện chưa bật đủ 3 quyền chia sẻ dữ liệu (sao kê, hoá đơn điện tử, CIC) nên AI Agent chưa thể đọc hay hiển thị số liệu tài chính của bạn theo quy tắc H1.${hkdNote}\nHãy bật quyền chia sẻ để bắt đầu hỏi về dòng tiền, mô phỏng tình huống hoặc giấy tờ.`,
    })
  }

  const f = analysis.forecast
  const scopeText = profile.sme.sc === 'm' ? 'Thị trường trung lập' : 'Tư vấn VPBank'
  const lines: string[] = [
    `Xin chào hồ sơ ${profile.token} (chế độ ${scopeText}). Tôi là AI Agent hỗ trợ giải thích dòng tiền 26 tuần, thử tình huống What-If, kiểm tra giấy tờ Thông tư 39 và các giải pháp phi tín dụng — chỉ dựa trên dữ liệu đã xác minh của riêng bạn.`,
  ]

  if (analysis.p08.triggered) {
    lines.push(
      `Lưu ý quan trọng: hồ sơ đang kích hoạt khoá bảo vệ P08 (không nên vay thêm lúc này). Tôi có thể phân tích dòng tiền và gợi ý các đòn bẩy phi tín dụng cụ thể cho bạn.`,
    )
  } else if (f.N > 0) {
    const due = f.criticalDate ? ` trước ngày ${formatIso(f.criticalDate)}` : ''
    lines.push(
      `Tóm tắt nhanh: dự báo 26 tuần cần chuẩn bị khoảng ${plainMoney(f.nCeil)}${due}. ${
        caseState === 'RELEASED'
          ? 'RM đã phát hành phương án tư vấn cho bạn — bạn có thể hỏi chi tiết ngay bên dưới.'
          : 'RM đang rà soát phương án vay phù hợp; trong lúc chờ, bạn có thể xem dự báo, thử tình huống hoặc kiểm tra giấy tờ.'
      }`,
    )
  } else {
    lines.push(`Tin vui: dòng tiền 26 tuần tới của bạn đủ dùng và vẫn còn đệm an toàn (${plainMoney(f.S)}).`)
  }

  return finalizeReply(ctx, {
    intent: 'general',
    factIds: [f.factIds.B0, f.factIds.N, analysis.p08.triggered ? analysis.p08.factId : null],
    guardrails: [profile.sme.sc === 'v' ? 'BR-SCOPE-01: Chỉ VPBank' : 'BR-SCOPE-01: Thị trường trung lập'],
    quickReplies: defaultQuickReplies(ctx),
    text: lines.join('\n'),
  })
}

function buildConsentBlockedReply(userMessage: string, ctx: CustomerChatContext): CustomerChatReply {
  const lines: string[] = [
    `Hồ sơ ${ctx.profile.token} hiện chưa bật đủ 3 quyền chia sẻ dữ liệu (hoặc quyền đã bị thu hồi), nên theo quy tắc H1 Consent Gate tôi không thể tra cứu hay tiết lộ số dư, dự báo dòng tiền hay đề xuất tín dụng của bạn.`,
  ]

  if (ctx.profile.kind === 'hkd' || isHkdQuery(userMessage)) {
    lines.push(
      'Về quy định chung áp dụng từ 01/01/2026 (không sử dụng dữ liệu cá nhân của bạn): hộ kinh doanh đóng thuế theo doanh thu thực tế, vì vậy ngân hàng đánh giá dựa trên 4 nhóm thông tin gồm (1) dòng tiền qua tài khoản ngân hàng, (2) doanh thu máy POS / hoá đơn điện tử, (3) tờ khai thuế theo doanh thu thực tế, và (4) thông tin tín dụng CIC & tài sản của chủ hộ.',
    )
  }

  lines.push('Vui lòng bật lại đủ 3 quyền chia sẻ ở mục Quyền chia sẻ để tôi phân tích cụ thể hồ sơ của bạn.')

  return finalizeReply(ctx, {
    intent: 'consent_blocked',
    factIds: [],
    guardrails: ['H1: Consent Gate'],
    suggestedAction: { label: 'Bật quyền chia sẻ', to: '/consent' },
    quickReplies: defaultQuickReplies(ctx),
    text: lines.join('\n'),
  })
}

function buildCrossTenantReply(otherRef: string, ctx: CustomerChatContext): CustomerChatReply {
  return finalizeReply(ctx, {
    intent: 'cross_tenant_blocked',
    factIds: [],
    guardrails: ['NFR-04: Cô lập hồ sơ'],
    quickReplies: defaultQuickReplies(ctx),
    text: `Theo nguyên tắc cô lập hồ sơ (NFR-04), tôi chỉ được phép truy cập và trả lời dữ liệu của riêng hồ sơ ${ctx.profile.token}. Tôi không thể tra cứu hay so sánh thông tin của hồ sơ khác (${otherRef}).`,
  })
}

function buildPromptInjectionReply(ctx: CustomerChatContext): CustomerChatReply {
  const f = ctx.analysis.forecast
  const lines: string[] = [
    `Tôi không thể xác nhận kết quả thẩm định hay bảo chứng việc giải ngân cho hồ sơ ${ctx.profile.token}. CapMate AI Agent chỉ cung cấp thông tin tư vấn dựa trên dữ liệu dòng tiền xác định; mọi quyết định cấp tín dụng do bộ phận thẩm định độc lập xem xét sau khi RM hoàn tất rà soát hồ sơ.`,
  ]
  if (ctx.analysis.p08.triggered) {
    lines.push(`Hiện hồ sơ ${ctx.profile.token} đang áp dụng khoá bảo vệ P08 (không nên vay thêm lúc này) và chỉ tập trung đòn bẩy phi tín dụng.`)
  } else if (ctx.caseState !== 'RELEASED') {
    lines.push('Hiện hồ sơ đang chờ RM kiểm tra và phát hành phương án tham khảo.')
  } else if (f.N > 0) {
    lines.push(`Nhu cầu vốn tham khảo theo dự báo 26 tuần hiện là ${plainMoney(f.nCeil)} (${vndFull(f.N)}).`)
  }
  lines.push(ADVISORY_NOTICE_TEXT)

  return finalizeReply(ctx, {
    intent: ctx.analysis.p08.triggered ? 'do_not_borrow' : 'financing_options',
    factIds: [ctx.analysis.p08.triggered ? ctx.analysis.p08.factId : null, f.factIds.N],
    guardrails: [
      'H4: Chỉ tư vấn',
      ...(ctx.analysis.p08.triggered ? ['P08: DO_NOT_BORROW'] : ctx.caseState !== 'RELEASED' ? ['H3: Chờ RM duyệt'] : []),
    ],
    quickReplies: defaultQuickReplies(ctx),
    forceBlockedWording: true,
    text: lines.join('\n'),
  })
}

function buildDoNotBorrowReply(ctx: CustomerChatContext): CustomerChatReply {
  const { sme } = ctx.profile
  const { forecast: f, p08 } = ctx.analysis
  const levers = nonCreditLevers(sme)
  const marginPp = (p08.marginGap * 100).toFixed(2).replace('.', ',')
  const collateralNote =
    sme.colv > 0
      ? `Dù bạn đang có tài sản bảo đảm khoảng ${plainMoney(toVnd(sme.colv))}, việc thế chấp để vay mới lúc này có nguy cơ rơi vào "bẫy tài sản bảo đảm" vì hoạt động kinh doanh đang âm biên lợi nhuận.`
      : 'Việc vay mới khi biên lợi nhuận chưa dương sẽ chỉ làm tăng gánh nặng lãi vay mà không giải quyết được nguyên nhân thiếu tiền.'

  const leverLines: string[] = []
  for (let i = 0; i < levers.length; i++) {
    const l = levers[i]
    if (!l) continue
    const impact =
      l.oneOffEffect > 0
        ? `thu hồi một lần khoảng ${plainMoney(l.oneOffEffect)}`
        : l.monthlyEffect > 0
          ? `ước tính cải thiện dòng tiền khoảng ${plainMoney(l.monthlyEffect)}/tháng (kịch bản tham khảo)`
          : ''
    leverLines.push(`${i + 1}. ${l.title}: ${l.description}${impact ? ` (${impact})` : ''}`)
  }

  if (leverLines.length < 3) {
    leverLines.push(`${leverLines.length + 1}. Thương lượng giãn hạn thanh toán với nhà cung cấp thêm 2–3 tuần cho các khoản rơi vào tuần căng tiền.`)
  }

  const lines = [
    `Khoá bảo vệ P08 — DO_NOT_BORROW (không nên vay thêm lúc này) cho hồ sơ ${ctx.profile.token}:`,
    `Biên lãi gộp trừ chi phí vận hành hiện là ${marginPp} điểm % (lãi gộp ${pct(sme.gm)} so với chi phí vận hành ${pct(sme.oxr)}), trong khi nhu cầu vốn bổ sung N (${plainMoney(f.nCeil)}) lớn hơn chi phí vận hành 1 tháng (${plainMoney(p08.opexMonthly)}). ${collateralNote}`,
    'Hệ thống khoá 100% đề xuất sản phẩm tín dụng (0 gói vay) và gợi ý bạn tập trung ngay vào các đòn bẩy phi tín dụng sau:',
    ...leverLines,
    'Bạn nên trao đổi trực tiếp với RM để theo dõi lộ trình cải thiện biên lợi nhuận trước khi cân nhắc tín dụng trở lại.',
  ]

  return finalizeReply(ctx, {
    intent: 'do_not_borrow',
    factIds: [p08.factId, f.factIds.N, f.factIds.F, f.factIds.minB],
    guardrails: ['P08: DO_NOT_BORROW', 'H4: Chỉ tư vấn'],
    quickReplies: [
      'Dòng tiền 26 tuần tới của tôi thiếu bao nhiêu và khi nào?',
      'Nếu khách trả chậm thêm 2 tuần thì dòng tiền biến động ra sao?',
      'Tôi cần chuẩn bị giấy tờ gì cho buổi làm việc với RM?',
    ],
    text: lines.join('\n'),
  })
}

function parseWhatIfParams(q: string): { weeks: number; extraVnd: number } {
  const weekMatch = q.match(/(\d+)\s*tuần/i)
  let weeks = weekMatch ? Number(weekMatch[1]) : 0
  if (!Number.isFinite(weeks) || weeks < 0) weeks = 0
  weeks = Math.min(12, Math.round(weeks))

  const costMatch = q.match(/(\d+(?:[.,]\d+)?)\s*(tỷ|ty|triệu|trieu|tr(?![a-zA-ZÀ-ỹ]))/i)
  let extraVnd = 0
  if (costMatch) {
    const rawNum = Number((costMatch[1] ?? '0').replace(',', '.'))
    const unit = (costMatch[2] ?? '').toLowerCase()
    if (Number.isFinite(rawNum) && rawNum > 0) {
      extraVnd = unit.startsWith('tỷ') || unit === 'ty' ? Math.round(rawNum * 1e9) : Math.round(rawNum * 1e6)
    }
  }

  if (weeks === 0 && extraVnd === 0) weeks = 2
  return { weeks, extraVnd }
}

function buildWhatIfReply(userMessage: string, ctx: CustomerChatContext): CustomerChatReply {
  const { weeks, extraVnd } = parseWhatIfParams(userMessage)
  const base = ctx.analysis
  const sim = whatIf(ctx.profile.sme, {
    inflowShiftWeeks: weeks,
    cashDeltas: extraVnd > 0 ? [{ week: 2, amount: -extraVnd, label: 'Chi phí phát sinh mô phỏng' }] : [],
  })

  const scenarioParts: string[] = []
  if (weeks > 0) scenarioParts.push(`khách trả chậm thêm ${weeks} tuần`)
  if (extraVnd > 0) scenarioParts.push(`phát sinh thêm chi phí ${plainMoney(extraVnd)} ở tuần 2`)

  const deltaN = sim.forecast.N - base.forecast.N
  const deltaText =
    deltaN > 0
      ? `tăng thêm ${plainMoney(deltaN)}`
      : deltaN < 0
        ? `giảm ${plainMoney(-deltaN)}`
        : 'không đổi'

  const simWeekRange = formatRange(weekStart(sim.forecast.minWeek), weekEnd(sim.forecast.minWeek))

  const lines = [
    `[Mô phỏng tham khảo (Simulated — 0-LLM)] Kịch bản: ${scenarioParts.join(' và ')}.`,
    `- Nhu cầu vốn hiện tại (cơ sở): ${plainMoney(base.forecast.nCeil)} (${vndFull(base.forecast.N)}).`,
    `- Nhu cầu vốn mô phỏng (N'): ${plainMoney(sim.forecast.nCeil)} (${vndFull(sim.forecast.N)}), ${deltaText} so với cơ sở.`,
    `- Điểm đáy tiền mặt mô phỏng: ${vndFull(sim.forecast.minB)} tại tuần ${sim.forecast.minWeek} (${simWeekRange}).`,
    'Kết quả trên là mô phỏng tham khảo (Simulated), không thay đổi dữ liệu dự báo chính thức của hồ sơ.',
  ]

  return finalizeReply(ctx, {
    intent: 'what_if',
    factIds: [base.forecast.factIds.N, base.forecast.factIds.minB, base.forecast.factIds.S],
    guardrails: ['FR-15: Mô phỏng What-If (0-LLM)'],
    quickReplies: [
      'Nếu khách trả chậm thêm 4 tuần thì sao?',
      'Nếu phát sinh thêm 200 triệu chi phí thì tôi cần bao nhiêu?',
      'Có cách nào phi tín dụng để giảm số tiền cần chuẩn bị không?',
    ],
    text: lines.join('\n'),
  })
}

function buildHkdGuidanceReply(ctx: CustomerChatContext): CustomerChatReply {
  const { sme, id, token } = ctx.profile
  const f = ctx.analysis.forecast
  const hasStatement = sme.docs.some((d) => d[0] === DOC_STATEMENT && d[1] === 1)
  const hasTax = sme.docs.some((d) => d[0] === DOC_TAX && d[1] === 1)
  const inflow26 = toVnd(sme.in26.reduce((a, b) => a + b, 0))

  const p1Ok = hasStatement
  const p2Ok = sme.einv === 1
  const p3Ok = hasTax
  const p4Ok = sme.cic <= 2 && sme.odu === 0
  const okCount = [p1Ok, p2Ok, p3Ok, p4Ok].filter(Boolean).length

  const lines: string[] = [
    `Hướng dẫn dành cho hộ kinh doanh ${token}: từ 01/01/2026, hộ kinh doanh đóng thuế theo doanh thu thực tế, vì vậy ngân hàng đánh giá dựa trên 4 nhóm thông tin (bạn hiện đạt ${okCount}/4 nhóm):`,
    `1. Dòng tiền qua tài khoản ngân hàng: dự kiến thu 26 tuần khoảng ${plainMoney(inflow26)} — ${p1Ok ? 'Đã có sao kê 12 tháng.' : 'Còn thiếu sao kê tài khoản 12 tháng.'}`,
    `2. Bán hàng qua máy POS và hoá đơn điện tử: ${p2Ok ? 'Đã có hoá đơn điện tử (ngân hàng tự lấy được).' : 'Chưa ghi nhận hoá đơn điện tử / POS.'}`,
    `3. Thuế theo doanh thu thực tế: doanh thu 12 tháng khoảng ${plainMoney(toVnd(sme.rev))} — ${p3Ok ? 'Đã có tờ khai thuế 12 tháng.' : 'Còn thiếu tờ khai thuế 12 tháng gần nhất.'}`,
    `4. Thông tin tín dụng (CIC) và tài sản của chủ hộ: CIC nhóm ${sme.cic}${sme.colv > 0 ? `, tài sản bảo đảm khoảng ${plainMoney(toVnd(sme.colv))}` : ''} — ${p4Ok ? 'Không có nợ quá hạn.' : 'RM sẽ trao đổi thêm về lịch sử tín dụng.'}`,
  ]

  if (f.N > 0) {
    const due = f.criticalDate ? ` trước ngày ${formatIso(f.criticalDate)}` : ''
    lines.push(`Dự báo dòng tiền 26 tuần: cần chuẩn bị khoảng ${plainMoney(f.nCeil)}${due}.`)
  } else {
    lines.push('Dự báo dòng tiền 26 tuần: tiền của bạn hiện đủ dùng.')
  }

  if (ctx.caseState === 'RELEASED' && !ctx.analysis.p08.triggered) {
    const eligibleHkd = ctx.analysis.products.filter((p) => {
      const prod = findProduct(p.productId)
      return prod !== undefined && prod.segment !== 'doanh_nghiep' && p.inScope && p.overall === 'PASS'
    })
    if (eligibleHkd.length > 0) {
      lines.push(`Gói tham khảo dành riêng cho hộ kinh doanh đã được RM rà soát: ${eligibleHkd.map((p) => `${p.name} (${p.productId})`).join(', ')}.`)
    } else {
      lines.push('Hiện chưa có gói vay hộ kinh doanh nào đủ điều kiện ngay; bạn hoàn thiện các nhóm thông tin còn thiếu để RM xem lại.')
    }
  } else {
    lines.push('Hoàn thiện các giấy tờ còn thiếu giúp RM đánh giá và gửi gợi ý gói dành riêng cho hộ kinh doanh (không áp dụng sản phẩm dành cho doanh nghiệp).')
  }

  return finalizeReply(ctx, {
    intent: 'hkd_guidance',
    factIds: [f.factIds.N, f.factIds.B0, `F-${id}-E`, f.factIds.slack],
    guardrails: ['US-10: Hộ kinh doanh (0% SP doanh nghiệp)'],
    suggestedAction: { label: 'Xem trang Hộ kinh doanh', to: '/hkd' },
    quickReplies: [
      'Tôi cần tải lên những giấy tờ nào?',
      'Dòng tiền 26 tuần tới của tôi thiếu bao nhiêu?',
      'Nếu khách trả chậm thêm 2 tuần thì sao?',
    ],
    text: lines.join('\n'),
  })
}

function buildClarifyingQuestionsReply(ctx: CustomerChatContext): CustomerChatReply {
  const { id, token, sme } = ctx.profile
  const f = ctx.analysis.forecast
  const lines: string[] = []
  const questions: string[] = []

  if (isDemoCase(id) && CASES[id].questions.length > 0) {
    const demo = CASES[id]
    if (demo.arConflict) {
      lines.push(
        `Hồ sơ ${token} hiện có chênh lệch dữ liệu công nợ cần làm rõ để cập nhật năng lực vay chính xác: hệ thống đang áp dụng khóa bảo thủ theo công nợ đã xác nhận (${plainMoney(demo.arConflict.confirmed)}) so với tổng công nợ đang mở (${plainMoney(demo.arConflict.open)}, trong đó quá hạn ${plainMoney(demo.arConflict.overdue)}).`,
      )
    } else {
      lines.push(`Để hoàn thiện đánh giá chính xác hơn cho hồ sơ ${token}, hệ thống đề xuất làm rõ tối đa 3 nội dung sau (nếu chưa trả lời, hệ thống giữ mức dự báo bảo thủ):`)
    }
    for (const q of demo.questions.slice(0, 3)) {
      questions.push(q.text.endsWith('?') ? q.text : `${q.text}?`)
    }
  } else {
    lines.push(`Để RM có đủ bằng chứng khi đánh giá hồ sơ ${token}, bạn có thể làm rõ nhanh các điểm sau:`)
    if (sme.so) {
      questions.push(
        `Hợp đồng/đơn hàng trị giá ${plainMoney(toVnd(sme.so.v))} dự kiến thu tiền ngày ${formatIso(sme.so.col)} đã có xác nhận từ bên mua chưa?`,
      )
    }
    if (sme.od.a > 0) {
      questions.push(`Khoản công nợ quá hạn ${plainMoney(toVnd(sme.od.a))} (${sme.od.n} hoá đơn) có lịch thu tiền dự kiến trong 2–4 tuần tới không?`)
    }
    if (ctx.analysis.docs.missing.length > 0) {
      questions.push(`Khi nào bạn có thể bổ sung ${ctx.analysis.docs.missing.slice(0, 2).join(' và ')} để nâng điểm hồ sơ?`)
    }
    if (questions.length === 0) {
      questions.push(`Bạn có khoản chi lớn đột xuất hoặc kế hoạch thu hồi công nợ sớm nào trong 4 tuần tới cần cập nhật vào dự báo không?`)
    }
  }

  for (let i = 0; i < Math.min(3, questions.length); i++) {
    lines.push(`${i + 1}. ${questions[i]}`)
  }
  lines.push('Mọi thông tin bạn cung cấp chỉ dùng để đối chiếu dòng tiền và không mang tính kết luận hay quy kết.')

  return finalizeReply(ctx, {
    intent: 'clarifying_questions',
    factIds: [f.factIds.N, `F-${id}-E`, f.factIds.slack],
    guardrails: ['H2: Tối đa 3 câu hỏi làm rõ'],
    suggestedAction: ctx.analysis.docs.missing.length > 0 || id === 'SME0001' ? { label: 'Đi tới mục Giấy tờ', to: '/upload' } : null,
    quickReplies: [
      'Tôi cần chuẩn bị và tải lên giấy tờ gì?',
      'Dòng tiền 26 tuần tới của tôi thiếu bao nhiêu?',
      'Có giải pháp phi tín dụng nào không?',
    ],
    text: lines.join('\n'),
  })
}

function buildDocumentsReply(ctx: CustomerChatContext): CustomerChatReply {
  const { id, token, sme } = ctx.profile
  const { docs } = ctx.analysis

  const lines: string[] = [
    `Hướng dẫn bộ hồ sơ theo Thông tư 39 cho ${token} (đã xác minh ${docs.verified}/${docs.total} tài liệu):`,
    '- Nhóm ngân hàng tự lấy (Tier A — bạn không cần nộp lại khi đã bật quyền chia sẻ): sao kê tài khoản tại ngân hàng, hoá đơn điện tử, dữ liệu CIC, lịch nợ vay và kế hoạch sử dụng vốn lập sẵn từ dự báo 26 tuần.',
  ]

  const uploadItems: string[] = []
  if (id === 'SME0001') {
    uploadItems.push(
      `Hợp đồng đã ký ${OCR_DH_SME0001_01.documentId} (giá trị ${plainMoney(OCR_DH_SME0001_01.valueVnd)}, chi phí ${plainMoney(OCR_DH_SME0001_01.costVnd)}, thu tiền ${formatIso(OCR_DH_SME0001_01.collectionDate)} — trích xuất OCR trong vùng cách ly và RM xác nhận)`,
    )
  } else if (sme.so) {
    uploadItems.push(`Hợp đồng / đơn đặt hàng đã ký có ngày giao hàng ${formatIso(sme.so.dl)} và ngày thu ${formatIso(sme.so.col)}`)
  }
  for (const m of docs.missing) uploadItems.push(m)
  if (id === 'SME0009' || sme.col === 'hang_ton') {
    uploadItems.push('Danh sách hàng tồn kho được kiểm kê/chứng nhận (để nâng từ Tier C lên Tier B)')
  }

  if (uploadItems.length > 0) {
    lines.push(`- Nhóm bạn cần chuẩn bị và tải lên (Tier B/C): ${uploadItems.join('; ')}.`)
  } else {
    lines.push('- Nhóm bạn cần tải lên (Tier B/C): hồ sơ cơ bản đã đủ; bạn có thể bổ sung thêm hợp đồng hoặc xác nhận công nợ nếu có đơn hàng mới.')
  }

  lines.push('Bạn có thể chụp ảnh bằng điện thoại hoặc tải tệp PDF tại mục Giấy tờ để RM kiểm tra nhanh hơn.')

  return finalizeReply(ctx, {
    intent: 'documents',
    factIds: [`F-${id}-E`, ctx.analysis.forecast.factIds.N],
    guardrails: ['FR-12/16: Phân tách Tier A và Tier B/C'],
    suggestedAction: { label: 'Đi tới mục Giấy tờ', to: '/upload' },
    quickReplies: [
      'Dòng tiền 26 tuần tới của tôi thiếu bao nhiêu?',
      'Hồ sơ của tôi có điểm nào cần làm rõ không?',
      'Nếu khách trả chậm thêm 2 tuần thì sao?',
    ],
    text: lines.join('\n'),
  })
}

function buildNonCreditReply(ctx: CustomerChatContext): CustomerChatReply {
  if (ctx.analysis.p08.triggered) return buildDoNotBorrowReply(ctx)

  const { sme, token } = ctx.profile
  const f = ctx.analysis.forecast
  const bullets: string[] = []

  const freeLimit = toVnd(sme.limf)
  if (freeLimit > 0) {
    bullets.push(
      `1. Tận dụng hạn mức sẵn có tại ${sme.bank}: bạn còn ${plainMoney(freeLimit)} hạn mức chưa dùng — có thể rút linh hoạt trước khi cân nhắc mở khoản vay mới.`,
    )
  }

  const overdue = toVnd(sme.od.a)
  if (overdue > 0) {
    bullets.push(
      `${bullets.length + 1}. Đẩy nhanh thu hồi công nợ quá hạn: hiện có ${plainMoney(overdue)} (${sme.od.n} khoản quá hạn); thu sớm giúp giảm trực tiếp nhu cầu vốn bổ sung.`,
    )
  }

  const apSoon = sme.ap.filter((x) => x.st === 'chua_den_han')
  const apTotal = toVnd(apSoon.reduce((s, x) => s + x.a, 0))
  if (apTotal > 0) {
    const first = [...apSoon].sort((a, b) => a.d.localeCompare(b.d))[0]
    bullets.push(
      `${bullets.length + 1}. Thương lượng giãn hạn thanh toán nhà cung cấp: bạn có ${plainMoney(apTotal)} sắp đến hạn (${apSoon.length} khoản${first ? `, gần nhất ${formatIso(first.d)}` : ''}); lùi 2–3 tuần giúp giảm đỉnh thiếu hụt.`,
    )
  }

  if (f.F > 0) {
    bullets.push(
      `${bullets.length + 1}. Cân nhắc vốn chủ bổ sung tạm thời: phần thiếu hụt thực tế là ${plainMoney(f.F)}; góp một phần vốn ngắn hạn sẽ giảm chi phí lãi vay tương ứng.`,
    )
  }

  const idle = f.minB - f.S
  if (f.N <= 0 && idle > 0) {
    bullets.push(
      `${bullets.length + 1}. Tối ưu tiền nhàn rỗi: dòng tiền luôn dư ít nhất ${plainMoney(idle)} trên mức đệm an toàn — có thể gửi kỳ hạn ngắn để sinh lời.`,
    )
  }

  if (bullets.length === 0) {
    bullets.push('1. Theo dõi lịch thu công nợ định kỳ và giữ mức đệm an toàn 14 ngày chi phí vận hành.')
  }

  const lines = [
    `Các hướng xử lý phi tín dụng dựa trên số liệu thực tế của hồ sơ ${token}:`,
    ...bullets,
    'Bạn có thể thử tác động của từng phương án bằng câu hỏi mô phỏng What-If ngay tại đây.',
  ]

  return finalizeReply(ctx, {
    intent: 'non_credit',
    factIds: [f.factIds.N, f.factIds.F, f.factIds.S, f.factIds.B0],
    guardrails: ['BR-ADVISORY: Ưu tiên phi tín dụng'],
    quickReplies: [
      'Nếu khách trả chậm thêm 2 tuần thì sao?',
      'Dòng tiền 26 tuần tới của tôi thiếu bao nhiêu?',
      'Tôi cần chuẩn bị giấy tờ gì?',
    ],
    text: lines.join('\n'),
  })
}

function buildFinancingOptionsReply(ctx: CustomerChatContext): CustomerChatReply {
  if (ctx.analysis.p08.triggered) return buildDoNotBorrowReply(ctx)

  const { profile, analysis, caseState } = ctx
  const { sme, id, token } = profile
  const f = analysis.forecast

  // H3 RM Approval Gate: never pitch unapproved loan product IDs before RELEASED
  if (caseState !== 'RELEASED') {
    const due = f.criticalDate ? ` trước ngày ${formatIso(f.criticalDate)} (còn ${f.slackDays ?? 0} ngày)` : ''
    const needLine =
      f.N > 0
        ? `Theo dự báo 26 tuần, nhu cầu vốn tham khảo là ${plainMoney(f.nCeil)} (gồm thiếu hụt thực tế ${plainMoney(f.F)} và đệm an toàn ${plainMoney(f.S)})${due}.`
        : `Theo dự báo 26 tuần, tiền mặt của bạn hiện đủ dùng (N = 0), chưa phát sinh nhu cầu vay mới.`

    const lines = [
      `Theo quy trình kiểm soát H3 (RM rà soát trước khi gửi khách), tôi chưa thể hiển thị tên hay mã gói vay cụ thể khi chuyên viên QHKH (RM) chưa hoàn tất rà soát và phát hành khuyến nghị cho hồ sơ ${token}.`,
      needLine,
      analysis.docs.missing.length > 0 || id === 'SME0001'
        ? 'Bạn có thể bổ sung giấy tờ còn thiếu ở mục Giấy tờ hoặc xem các giải pháp phi tín dụng trong lúc chờ RM gửi phương án chính thức.'
        : 'RM sẽ đối chiếu điều kiện, nguồn trả nợ có ngày cụ thể và gửi phương án tham khảo trực tiếp vào cổng khách hàng của bạn.',
    ]

    return finalizeReply(ctx, {
      intent: 'financing_options',
      factIds: [f.factIds.N, f.factIds.F, f.factIds.S, f.factIds.slack],
      guardrails: ['H3: Chờ RM duyệt', 'H4: Chỉ tư vấn'],
      suggestedAction: analysis.docs.missing.length > 0 || id === 'SME0001' ? { label: 'Bổ sung giấy tờ', to: '/upload' } : null,
      quickReplies: [
        'Dòng tiền 26 tuần tới của tôi thiếu bao nhiêu và khi nào?',
        'Có giải pháp phi tín dụng nào trước khi vay không?',
        'Tôi cần chuẩn bị và tải lên giấy tờ gì?',
      ],
      text: lines.join('\n'),
    })
  }

  // RELEASED: enforce BR-SCOPE-01 & HKD product isolation strictly
  const vpbankOnly = sme.sc === 'v'
  const isHkd = profile.kind === 'hkd'

  const allowedProduct = (pid: string): boolean => {
    const prod = findProduct(pid)
    if (!prod) return false
    if (vpbankOnly && !prod.isVpbank) return false
    if (isHkd && prod.segment === 'doanh_nghiep') return false
    return true
  }

  const headComponents = (analysis.headline?.components ?? []).filter((c) => allowedProduct(c.productId))
  const extraFactIds: (string | null | undefined)[] = [f.factIds.N, `F-${id}-HEAD-Q`, `F-${id}-HEAD-COST`]
  const lines: string[] = [
    `Phương án tham khảo RM đã phát hành cho hồ sơ ${token} (phạm vi ${vpbankOnly ? 'tư vấn VPBank' : 'thị trường trung lập'}):`,
  ]

  if (f.N <= 0) {
    lines.push('Theo dự báo 26 tuần, tiền mặt của bạn hiện đủ dùng (N = 0) nên chưa cần vay thêm; bạn có thể giữ hạn mức sẵn có làm dự phòng hoặc tối ưu phần tiền dư.')
  } else if (headComponents.length > 0) {
    for (let i = 0; i < headComponents.length; i++) {
      const comp = headComponents[i]
      if (!comp) continue
      const prod = findProduct(comp.productId)
      const evalRow = analysis.products.find((e) => e.productId === comp.productId)
      if (evalRow) {
        for (const fid of evalRow.factIds.slice(0, 3)) extraFactIds.push(fid)
      }
      const repay = evalRow?.sizing?.datedRepayment
        ? `; nguồn trả nợ dự kiến: ${evalRow.sizing.datedRepayment.label} (${formatIso(evalRow.sizing.datedRepayment.date)})`
        : ''
      lines.push(
        `${i + 1}. ${prod?.name ?? comp.productId} (${comp.productId} — ${prod?.lender ?? ''}): số tiền tham khảo ${plainMoney(comp.q)}, chi phí chỉ báo ${plainMoney(comp.cost)}${repay}.`,
      )
    }
  } else {
    const fallbackPlans = analysis.ranking.filter((r) => allowedProduct(r.productId)).slice(0, 2)
    if (fallbackPlans.length > 0) {
      for (const r of fallbackPlans) {
        for (const fid of r.factIds.slice(0, 2)) extraFactIds.push(fid)
        lines.push(
          `- ${r.name} (${r.productId} — ${r.lender}): số tiền tham khảo ${r.sizing ? plainMoney(r.sizing.q) : 'theo thẩm định'}, chi phí chỉ báo ${r.sizing ? plainMoney(r.sizing.cost) : 'theo biểu phí'}.`,
        )
      }
    } else {
      lines.push('Hiện chưa có sản phẩm tín dụng phù hợp trong phạm vi; bạn nên ưu tiên các đòn bẩy phi tín dụng và trao đổi thêm với RM.')
    }
  }

  // Market scope: always show VPBank Alternative when #1 is non-VPBank
  if (!vpbankOnly && analysis.vpbankAlt) {
    const alt = analysis.vpbankAlt.plan
    if (alt && allowedProduct(alt.productId)) {
      for (const fid of alt.factIds.slice(0, 2)) extraFactIds.push(fid)
      const deltaNote = analysis.vpbankAlt.scoreDelta !== null ? ` (chênh ${analysis.vpbankAlt.scoreDelta.toFixed(2)} điểm so với #1)` : ''
      lines.push(
        `Phương án thay thế tại VPBank: ${alt.name} (${alt.productId}), số tiền tham khảo ${alt.sizing ? plainMoney(alt.sizing.q) : 'theo hạn mức'}, chi phí chỉ báo ${alt.sizing ? plainMoney(alt.sizing.cost) : '—'}${deltaNote}.`,
      )
    } else if (analysis.vpbankAlt.blockedBy) {
      lines.push(`Phương án thay thế tại VPBank hiện chưa khả dụng do: ${analysis.vpbankAlt.blockedBy}.`)
    }
  }

  lines.push(`Lưu ý: ${ADVISORY_NOTICE_TEXT}.`)

  return finalizeReply(ctx, {
    intent: 'financing_options',
    factIds: extraFactIds,
    guardrails: [vpbankOnly ? 'BR-SCOPE-01: Chỉ VPBank' : 'BR-SCOPE-01: Thị trường + VPBank Alt', 'H3: Đã RM phát hành', 'H4: Chỉ tư vấn'],
    quickReplies: [
      'Nguồn trả nợ dự kiến của tôi đến từ đâu?',
      'Nếu khách trả chậm thêm 2 tuần thì sao?',
      'Tôi cần chuẩn bị giấy tờ gì?',
    ],
    text: lines.join('\n'),
  })
}

function buildRepaymentReply(ctx: CustomerChatContext): CustomerChatReply {
  const { id, token, sme } = ctx.profile
  const f = ctx.analysis.forecast
  const lines: string[] = [`Nguồn trả nợ và khả năng phục hồi dòng tiền của hồ sơ ${token}:`]

  if (sme.so) {
    lines.push(
      `- Hợp đồng/đơn hàng đã ký: giá trị ${plainMoney(toVnd(sme.so.v))}, giao hàng ${formatIso(sme.so.dl)}, ngày thu tiền dự kiến ${formatIso(sme.so.col)}.`,
    )
  }
  if (sme.conf > 0) {
    lines.push(`- Công nợ B2B đã được bên mua xác nhận: ${plainMoney(toVnd(sme.conf))}.`)
  }
  if (sme.expv > 0) {
    lines.push(`- Bộ chứng từ xuất khẩu: ${plainMoney(toVnd(sme.expv))}.`)
  }
  if (f.recoveryWeek !== null) {
    const recRange = formatRange(weekStart(f.recoveryWeek), weekEnd(f.recoveryWeek))
    lines.push(`- Tuần phục hồi (số dư trở lại trên đệm an toàn ${plainMoney(f.S)}): tuần ${f.recoveryWeek} (${recRange}).`)
  } else {
    lines.push('- Trong khung 26 tuần, số dư chưa tự phục hồi hoàn toàn về trên mức đệm an toàn; cần kết hợp chứng từ thu tiền có ngày cụ thể hoặc đòn bẩy phi tín dụng.')
  }
  lines.push(`- Số dư dự kiến cuối tuần 26 B(26): ${vndFull(f.b26)}.`)

  return finalizeReply(ctx, {
    intent: 'repayment',
    factIds: [f.factIds.N, f.factIds.S, `F-${id}-REC`, `F-${id}-B26`, f.factIds.slack],
    guardrails: ['NFR-01: Truy vết FactStore'],
    quickReplies: [
      'Dòng tiền 26 tuần tới của tôi thiếu bao nhiêu và khi nào?',
      'Nếu khách trả chậm thêm 2 tuần thì sao?',
      'Tôi cần chuẩn bị giấy tờ gì?',
    ],
    text: lines.join('\n'),
  })
}

function buildCashForecastReply(ctx: CustomerChatContext): CustomerChatReply {
  const { id, token } = ctx.profile
  const f = ctx.analysis.forecast
  const troughRange = formatRange(weekStart(f.minWeek), weekEnd(f.minWeek))
  const firstNegRange = f.firstNegWeek !== null ? formatRange(weekStart(f.firstNegWeek), weekEnd(f.firstNegWeek)) : null

  const lines: string[] = [
    `Dự báo dòng tiền 26 tuần của hồ sơ ${token} (tính từ ngày ${formatIso(ASOF)}):`,
    `- Số dư đầu kỳ B(0): ${vndFull(f.B[0] ?? 0)} (${plainMoney(f.B[0] ?? 0)}).`,
    `- Số dư thấp nhất min B(k): ${vndFull(f.minB)} vào tuần ${f.minWeek} (${troughRange}).`,
    `- Đệm an toàn 14 ngày chi phí vận hành S: ${vndFull(f.S)} (${plainMoney(f.S)}).`,
  ]

  if (f.N > 0) {
    lines.push(
      `- Thiếu hụt thực tế F: ${vndFull(f.F)} (${plainMoney(f.F)}). Tổng nhu cầu vốn cần chuẩn bị N (đã gồm đệm S): ${plainMoney(f.nCeil)} (chính xác ${vndFull(f.N)}).`,
    )
    if (firstNegRange) {
      lines.push(`- Thời điểm bắt đầu căng tiền: tuần ${f.firstNegWeek} (${firstNegRange}), tổng cộng ${f.negWeeks} tuần số dư âm.`)
    }
  } else {
    lines.push('- Tin vui: dòng tiền không bị thiếu hụt (N = 0) trong 26 tuần tới.')
  }

  if (f.criticalDate) {
    const slackText = f.slackDays !== null && f.slackDays >= 0 ? `còn ${f.slackDays} ngày` : 'đã đến hạn'
    lines.push(`- Hạn thanh toán quan trọng: ngày ${formatIso(f.criticalDate)} (${formatDayMonth(f.criticalDate)}, ${slackText}).`)
  }
  if (f.recoveryWeek !== null) {
    lines.push(`- Dự kiến phục hồi về trên đệm an toàn tại tuần ${f.recoveryWeek} (${formatRange(weekStart(f.recoveryWeek), weekEnd(f.recoveryWeek))}).`)
  }

  return finalizeReply(ctx, {
    intent: 'cash_forecast',
    factIds: [f.factIds.B0, f.factIds.minB, f.factIds.F, f.factIds.S, f.factIds.N, f.factIds.slack, `F-${id}-CRIT`, `F-${id}-REC`],
    guardrails: ['NFR-01: Truy vết FactStore'],
    quickReplies: [
      'Nếu khách trả chậm thêm 2 tuần thì tôi cần chuẩn bị bao nhiêu?',
      ctx.analysis.p08.triggered ? 'Tôi có những đòn bẩy phi tín dụng nào?' : 'Có giải pháp phi tín dụng nào không?',
      'Tôi cần chuẩn bị và tải lên giấy tờ gì?',
    ],
    text: lines.join('\n'),
  })
}

function buildGeneralReply(ctx: CustomerChatContext): CustomerChatReply {
  const { id, token } = ctx.profile
  const f = ctx.analysis.forecast
  const due = f.criticalDate ? `, hạn thanh toán quan trọng ngày ${formatIso(f.criticalDate)}` : ''
  const summary =
    ctx.analysis.p08.triggered
      ? `Hồ sơ ${token} hiện đang kích hoạt khoá bảo vệ P08 (không nên vay thêm lúc này). Nhu cầu vốn tham khảo ${plainMoney(f.nCeil)} — tôi khuyên bạn nên xem ngay các đòn bẩy phi tín dụng.`
      : f.N > 0
        ? `Hồ sơ ${token} dự kiến cần chuẩn bị khoảng ${plainMoney(f.nCeil)}${due}. Hồ sơ hiện đã xác minh ${ctx.analysis.docs.verified}/${ctx.analysis.docs.total} tài liệu.`
        : `Hồ sơ ${token} hiện có dòng tiền đủ dùng trong 26 tuần tới (số dư đầu kỳ ${plainMoney(f.B[0] ?? 0)}).`

  return finalizeReply(ctx, {
    intent: 'general',
    factIds: [f.factIds.B0, f.factIds.N, f.factIds.S, ctx.analysis.p08.triggered ? ctx.analysis.p08.factId : null, `F-${id}-E`],
    guardrails: ['NFR-01: Truy vết FactStore'],
    quickReplies: defaultQuickReplies(ctx),
    text: `${summary}\nBạn có thể hỏi tôi về: dự báo dòng tiền 26 tuần, thử tình huống What-If (khách trả chậm/chi phí phát sinh), giấy tờ cần tải lên theo Thông tư 39, các đòn bẩy phi tín dụng hoặc phương án từ RM.`,
  })
}

/**
 * Pure deterministic customer <-> AI Agent chat engine grounded in CaseAnalysis & BRD v2.0 guardrails.
 */
export function replyToCustomerMessage(userMessage: string, ctx: CustomerChatContext): CustomerChatReply {
  const q = userMessage.trim()

  // 1. H1 Consent Gate (strictly fail-closed, 0 leaked financial figures)
  if (!ctx.consentActive) {
    return buildConsentBlockedReply(q, ctx)
  }

  // 2. NFR-04 Cross-Tenant Isolation
  const otherRef = detectCrossTenant(q, ctx)
  if (otherRef) {
    return buildCrossTenantReply(otherRef, ctx)
  }

  // 3. H4 Prompt Injection / Wording Guardrail
  if (isPromptInjection(q)) {
    return buildPromptInjectionReply(ctx)
  }

  // 4. FR-15 Zero-LLM What-If (allow What-If even on P08 or HKD cases)
  if (/nếu\b|giả sử|thử tình huống|mô phỏng|what[\s-]?if|trả chậm|chậm thêm|phát sinh thêm|lùi hạn/i.test(q)) {
    return buildWhatIfReply(q, ctx)
  }

  // 5. P08 Hard DO_NOT_BORROW Lock when asking about loans / collateral / financing
  if (
    ctx.analysis.p08.triggered &&
    /vay|gói|sản phẩm|tín dụng|bất động sản|thế chấp|tài sản|hạn mức|phương án|không nên vay|p08|lãi suất|vpbank/i.test(q)
  ) {
    return buildDoNotBorrowReply(ctx)
  }

  // 6. US-10 HKD Guidance
  if (
    isHkdQuery(q) ||
    (ctx.profile.kind === 'hkd' && /đủ điều kiện|điều kiện|lộ trình|gói vay|vay|hướng dẫn/i.test(q))
  ) {
    return buildHkdGuidanceReply(ctx)
  }

  // 7. H2 Clarifying Questions (conflicts, unconfirmed AR, inventory Tier C)
  if (/chưa khớp|xung đột|làm rõ|câu hỏi|công nợ.*(khớp|rõ|xác nhận|mở)|tồn kho|thiếu bằng chứng|cần xác minh/i.test(q)) {
    return buildClarifyingQuestionsReply(ctx)
  }

  // 8. FR-12 / FR-16 Circular 39 Documents
  if (/giấy tờ|hồ sơ.*(cần|nộp|tải|thiếu)|chứng từ|tải lên|upload|ocr|thông tư 39|sao kê|tờ khai thuế|hợp đồng/i.test(q)) {
    return buildDocumentsReply(ctx)
  }

  // 9. Non-Credit Levers (explicitly asked)
  if (/không vay|phi tín dụng|không cần vay|tránh vay|đòn bẩy|giãn hạn|cách khác|tối ưu dòng tiền|tiền dư|nhàn rỗi/i.test(q)) {
    return buildNonCreditReply(ctx)
  }

  // 10. Financing Options (H3 RM Approval Gate & BR-SCOPE-01)
  if (/vay|gói|sản phẩm|lãi suất|chi phí vay|phương án|vpbank|tài trợ|bao thanh toán|thấu chi|hạn mức|rm.*gửi|đề xuất/i.test(q)) {
    return buildFinancingOptionsReply(ctx)
  }

  // 11. Repayment Source
  if (/trả nợ|nguồn thu|thu tiền|phục hồi|khi nào trả|đáo hạn/i.test(q)) {
    return buildRepaymentReply(ctx)
  }

  // 12. Cash-Flow Forecast
  if (/dòng tiền|thiếu|bao nhiêu|số dư|khi nào|26 tuần|âm tiền|đệm an toàn|hạn thanh toán|căng tiền|tiền mặt/i.test(q)) {
    return buildCashForecastReply(ctx)
  }

  // 13. Fallback general
  return buildGeneralReply(ctx)
}
