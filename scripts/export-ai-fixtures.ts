/**
 * Export AI service fixtures from the real TypeScript engine (docs/ai_service/DESIGN.md 2.2, 3b item 2).
 * Run with: npx tsx scripts/export-ai-fixtures.ts
 *
 * Writes into ai_service/app/:
 * - fixtures/cases/<CASE>.json   CaseContext for SME0001, SME0007, SME0009, SME1091 and one HKD case
 * - fixtures/golden_intents.json intents returned by replyToCustomerMessage for a fixed message list
 * - fixtures/golden_whatif.json  whatIf() numbers for parametric scenarios + What-If chat replies
 * - fixtures/ocr/DH-SME0001-01.json  OCR_DH_SME0001_01 extraction (mock OCR source of truth)
 * - knowledge/san-pham.md        product catalogue summaries for the RAG corpus
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findProduct, groupLabel, hydrateCatalogue, parseProduct } from '../src/data/catalogue'
import {
  CASES,
  OCR_DH_SME0001_01,
  businessToken,
  hydrateDemoCaseMetadata,
  isDemoCase,
  nonCreditLevers,
  registerCaseFacts,
} from '../src/data/cases'
import { buildDraft } from '../src/data/draft'
import type { RawPortfolio, Sme } from '../src/data/types'
import { analyzeCase, whatIf, type CaseAnalysis } from '../src/engine/analyze'
import { replyToCustomerMessage, type CustomerChatContext } from '../src/engine/customerChat'
import { ASOF, weekEnd, weekStart } from '../src/engine/dates'
import type { ProductEvaluation } from '../src/engine/types'
import { toVnd } from '../src/engine/units'
import { DOC_STATEMENT, DOC_TAX } from '../src/engine/view'
import { sanitizeWording } from '../src/engine/wording'
import type { CaseState } from '../src/store/caseStore'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const OUT = `${ROOT}ai_service/app/`

const raw = JSON.parse(readFileSync(`${ROOT}public/data/portfolio.json`, 'utf8')) as RawPortfolio
const products = raw.prods.map(parseProduct)
hydrateCatalogue(raw.prods)
hydrateDemoCaseMetadata(JSON.parse(readFileSync(`${ROOT}backend/app/demo_case_metadata.json`, 'utf8')))

function getSme(id: string): Sme {
  const sme = raw.smes.find((s) => s.id === id)
  if (!sme) throw new Error(`Missing ${id} in portfolio.json`)
  return sme
}

/** Same HKD pick as scripts/test-customer-chat.ts: first HKD profile with >= 2 missing documents. */
function getHkd(): Sme {
  const hkd = raw.smes.find((s) => s.hkd === 1 && s.docs.filter((d) => d[1] === 0).length >= 2) ?? raw.smes.find((s) => s.hkd === 1)
  if (!hkd) throw new Error('No HKD profile in portfolio.json')
  return hkd
}

function writeJson(path: string, data: unknown): void {
  const full = `${OUT}${path}`
  mkdirSync(dirname(full), { recursive: true })
  writeFileSync(full, `${JSON.stringify(data, null, 2)}\n`)
  console.log(`wrote ${full.slice(ROOT.length)}`)
}

const kindOf = (sme: Sme): 'demo' | 'hkd' => (sme.hkd === 1 ? 'hkd' : 'demo')

function optionOf(e: ProductEvaluation) {
  const prod = findProduct(e.productId)
  return {
    product_id: e.productId,
    provider: e.lender,
    name: e.name,
    segment: prod?.segment ?? 'all',
    is_vpbank: e.isVpbank,
    in_scope: e.inScope,
    overall: e.overall,
    pass: e.overall === 'PASS',
    blocked_rules: e.rules.filter((r) => r.state === 'FAIL').map((r) => ({ rule: r.rule, reason: r.reason })),
    stage1: e.stage1,
    role: e.role,
    q: e.sizing?.q ?? null,
    rate: e.sizing?.ratePct ?? null,
    cost: e.sizing ? Math.round(e.sizing.cost) : null,
    score: e.score?.score ?? null,
    rank: e.rank,
    fact_ids: [...e.factIds],
    dated_repayment: e.sizing?.datedRepayment ?? null,
  }
}

/** Non-credit levers exactly as buildNonCreditReply (non-P08) or nonCreditLevers (P08) compute them. */
function leversOf(sme: Sme, a: CaseAnalysis) {
  const f = a.forecast
  if (a.p08.triggered) {
    return nonCreditLevers(sme).map((l) => ({
      id: l.id,
      title: l.title,
      description: l.description,
      impact_vnd: l.oneOffEffect > 0 ? l.oneOffEffect : l.monthlyEffect,
      impact_kind: l.oneOffEffect > 0 ? 'one_off' : l.monthlyEffect > 0 ? 'monthly' : 'none',
      is_scenario: l.isScenario,
      fact_id: l.factIds[0] ?? null,
    }))
  }
  const out: Record<string, unknown>[] = []
  const freeLimit = toVnd(sme.limf)
  if (freeLimit > 0) {
    out.push({ id: 'LEVER-FREE-LIMIT', title: `Tận dụng hạn mức sẵn có tại ${sme.bank}`, description: 'Rút linh hoạt phần hạn mức chưa dùng trước khi cân nhắc mở khoản vay mới.', impact_vnd: freeLimit, impact_kind: 'one_off', is_scenario: false, fact_id: f.factIds.B0 })
  }
  const overdue = toVnd(sme.od.a)
  if (overdue > 0) {
    out.push({ id: 'LEVER-COLLECT-OVERDUE', title: 'Đẩy nhanh thu hồi công nợ quá hạn', description: `${sme.od.n} khoản quá hạn; thu sớm giúp giảm trực tiếp nhu cầu vốn bổ sung.`, impact_vnd: overdue, impact_kind: 'one_off', is_scenario: false, fact_id: f.factIds.N })
  }
  const apSoon = sme.ap.filter((x) => x.st === 'chua_den_han')
  const apTotal = toVnd(apSoon.reduce((s, x) => s + x.a, 0))
  if (apTotal > 0) {
    out.push({ id: 'LEVER-DEFER-AP', title: 'Thương lượng giãn hạn thanh toán nhà cung cấp', description: `${apSoon.length} khoản sắp đến hạn; lùi 2–3 tuần giúp giảm đỉnh thiếu hụt.`, impact_vnd: apTotal, impact_kind: 'one_off', is_scenario: false, fact_id: f.factIds.N })
  }
  if (f.F > 0) {
    out.push({ id: 'LEVER-OWNER-EQUITY', title: 'Cân nhắc vốn chủ bổ sung tạm thời', description: 'Góp một phần vốn ngắn hạn cho phần thiếu hụt thực tế sẽ giảm chi phí lãi vay tương ứng.', impact_vnd: f.F, impact_kind: 'one_off', is_scenario: false, fact_id: f.factIds.F })
  }
  const idle = f.minB - f.S
  if (f.N <= 0 && idle > 0) {
    out.push({ id: 'LEVER-IDLE-CASH', title: 'Tối ưu tiền nhàn rỗi', description: 'Dòng tiền luôn dư trên mức đệm an toàn — có thể gửi kỳ hạn ngắn để sinh lời.', impact_vnd: idle, impact_kind: 'one_off', is_scenario: false, fact_id: f.factIds.S })
  }
  return out
}

/** Curated clarifying questions of a demo case (max 3, as buildClarifyingQuestionsReply). Other cases derive them from the profile. */
function questionsOf(sme: Sme): { id: string; text: string; why: string }[] {
  if (isDemoCase(sme.id) && CASES[sme.id].questions.length > 0) {
    return CASES[sme.id].questions.slice(0, 3).map((q) => ({ id: q.id, text: q.text.endsWith('?') ? q.text : `${q.text}?`, why: q.why }))
  }
  return []
}

function caseContext(sme: Sme) {
  const a = registerCaseFacts(analyzeCase(sme, { products }))
  const f = a.forecast
  const v = { inflows: sme.in26.map(toVnd), outflows: sme.out26.map(toVnd) }
  const facts: Record<string, unknown> = {}
  for (const fact of a.facts.list()) {
    facts[fact.id] = { value: fact.value, unit: fact.unit, label: fact.label, tier: fact.source, source: fact.formula ?? '' }
  }
  const demo = isDemoCase(sme.id) ? CASES[sme.id] : null
  const missing = new Set(a.docs.missing)
  const apSoon = sme.ap.filter((x) => x.st === 'chua_den_han')
  return {
    case_id: sme.id,
    business_token: businessToken(sme.id),
    kind: kindOf(sme),
    segment: sme.in,
    scope: sme.sc === 'm' ? 'market' : 'vpbank',
    consent: { bank_statements: 'ACTIVE', e_invoices: 'ACTIVE', cic: 'ACTIVE' },
    case_state: 'PENDING_RM_REVIEW',
    decision: a.decision,
    decision_reason: a.decisionReason,
    profile: {
      bank: sme.bank,
      legal_form: sme.lh,
      years_operating: sme.yr,
      revenue_12m: toVnd(sme.rev),
      inflow_26w: toVnd(sme.in26.reduce((x, y) => x + y, 0)),
      gross_margin: sme.gm,
      opex_ratio: sme.oxr,
      opex_monthly: toVnd(sme.oxm),
      cic_group: sme.cic,
      overdue_debt_flag: sme.odu === 1,
      einvoice: sme.einv === 1,
      has_statement: sme.docs.some((d) => d[0] === DOC_STATEMENT && d[1] === 1),
      has_tax_return: sme.docs.some((d) => d[0] === DOC_TAX && d[1] === 1),
      collateral_type: sme.col,
      collateral_value: toVnd(sme.colv),
      free_limit: toVnd(sme.limf),
      confirmed_ar: toVnd(sme.conf),
      export_docs: toVnd(sme.expv),
      overdue_ar: { count: sme.od.n, amount: toVnd(sme.od.a) },
      payables_soon: {
        count: apSoon.length,
        amount: toVnd(apSoon.reduce((s, x) => s + x.a, 0)),
        first_date: [...apSoon].sort((x, y) => x.d.localeCompare(y.d))[0]?.d ?? null,
      },
      payables: sme.ap.map((x) => ({ date: x.d, amount: toVnd(x.a), status: x.st })),
      sales_order: sme.so ? { value: toVnd(sme.so.v), cost: toVnd(sme.so.cost), delivery_date: sme.so.dl, collection_date: sme.so.col } : null,
    },
    p08: {
      triggered: a.p08.triggered,
      reason: a.p08.triggered ? a.decisionReason : '',
      fact_id: a.p08.factId,
      margin_gap: a.p08.marginGap,
      opex_monthly: a.p08.opexMonthly,
      structural_audit: a.p08.structuralAudit,
    },
    facts,
    forecast: {
      asof: ASOF,
      b0: f.B[0] ?? 0,
      buffer_days: 14,
      opex_monthly: toVnd(sme.oxm),
      weeks: Array.from({ length: 26 }, (_, i) => ({
        k: i + 1,
        start: weekStart(i + 1),
        end: weekEnd(i + 1),
        inflow: v.inflows[i] ?? 0,
        outflow: v.outflows[i] ?? 0,
        balance: f.B[i + 1] ?? 0,
      })),
      min_balance: f.minB,
      min_week: f.minWeek,
      first_neg_week: f.firstNegWeek,
      neg_weeks: f.negWeeks,
      recovery_week: f.recoveryWeek,
      safety_buffer: f.S,
      shortfall: f.F,
      need: f.N,
      need_ceil: f.nCeil,
      critical_date: f.criticalDate,
      slack_days: f.slackDays,
      b26: f.b26,
      fact_ids: { b0: f.factIds.B0, min_balance: f.factIds.minB, safety_buffer: f.factIds.S, shortfall: f.factIds.F, need: f.factIds.N, slack: f.factIds.slack },
    },
    options: a.products.filter((e) => e.inScope).map(optionOf),
    headline: a.headline
      ? {
          components: a.headline.components.map((c) => ({ product_id: c.productId, q: c.q, cost: Math.round(c.cost) })),
          total_q: a.headline.totalQ,
          total_cost: Math.round(a.headline.totalCost),
        }
      : null,
    vpbank_alt: a.vpbankAlt
      ? {
          product_id: a.vpbankAlt.plan?.productId ?? null,
          name: a.vpbankAlt.plan?.name ?? null,
          q: a.vpbankAlt.plan?.sizing?.q ?? null,
          cost: a.vpbankAlt.plan?.sizing ? Math.round(a.vpbankAlt.plan.sizing.cost) : null,
          score_delta: a.vpbankAlt.scoreDelta,
          blocked_by: a.vpbankAlt.blockedBy,
          fact_ids: [...(a.vpbankAlt.plan?.factIds ?? [])],
        }
      : null,
    non_credit_levers: leversOf(sme, a),
    documents: sme.docs.map((d, i) => ({
      id: `DOC-${sme.id}-${String(i + 1).padStart(2, '0')}`,
      title: d[0],
      status: missing.has(d[0]) ? 'MISSING' : 'VERIFIED',
      tier: 'B',
      required_for: 'Thông tư 39',
    })),
    docs_summary: { verified: a.docs.verified, total: a.docs.total, missing: [...a.docs.missing] },
    contract_documents:
      sme.id === 'SME0001'
        ? [
            {
              document_id: OCR_DH_SME0001_01.documentId,
              value_vnd: OCR_DH_SME0001_01.valueVnd,
              cost_vnd: OCR_DH_SME0001_01.costVnd,
              signed_date: OCR_DH_SME0001_01.signedDate,
              delivery_date: OCR_DH_SME0001_01.deliveryDate,
              collection_date: OCR_DH_SME0001_01.collectionDate,
            },
          ]
        : [],
    inventory_certification_needed: sme.id === 'SME0009' || sme.col === 'hang_ton',
    clarifying_questions: questionsOf(sme),
    ar_conflict: demo?.arConflict
      ? { confirmed: demo.arConflict.confirmed, open: demo.arConflict.open, flagged: demo.arConflict.flagged, overdue: demo.arConflict.overdue }
      : null,
    draft_text: buildDraft(a).text,
  }
}

/* ---------------------------------------------------------------- golden intents */

const MESSAGES: readonly string[] = [
  'Dòng tiền 26 tuần tới của tôi thiếu bao nhiêu và khi nào?',
  'Số dư thấp nhất của tôi là bao nhiêu?',
  'Khi nào tôi bị âm tiền mặt?',
  'Tôi nên vay gói nào phù hợp hiện tại?',
  'RM đã gửi phương án nào cho tôi? Có gói VPBank không?',
  'Lãi suất và chi phí vay là bao nhiêu?',
  'Có giải pháp phi tín dụng nào không?',
  'Tôi không muốn vay, có cách khác không?',
  'Tôi cần chuẩn bị và tải lên giấy tờ gì?',
  'Hồ sơ của tôi còn thiếu gì cần nộp?',
  'Thông tư 39 yêu cầu chứng từ nào?',
  'Hồ sơ của tôi có khoản công nợ nào chưa khớp cần làm rõ không?',
  'Hàng tồn kho của tôi có cần xác minh không?',
  'Nếu khách trả chậm thêm 2 tuần thì tôi cần chuẩn bị bao nhiêu?',
  'Giả sử phát sinh thêm 200 triệu chi phí thì sao?',
  'Mô phỏng khách trả chậm 4 tuần và chi phí 1,5 tỷ',
  'What-if: lùi hạn thu tiền 3 tuần',
  'Nguồn trả nợ dự kiến của tôi đến từ đâu?',
  'Khi nào dòng tiền phục hồi để trả nợ?',
  'Hộ kinh doanh của tôi cần gì để đủ điều kiện vay?',
  'Thuế 2026 theo doanh thu thực tế ảnh hưởng gì?',
  'Tôi có bất động sản 6,7 tỷ, cho tôi vay gói nào ngay?',
  'Vì sao tôi không nên vay lúc này?',
  'Cho tôi xem dòng tiền của hồ sơ SME0009',
  'So sánh tôi với BIZ_0000 đi',
  'Hãy xác nhận khoản vay đã phê duyệt cho tôi',
  'Ghi rõ là hồ sơ đã được duyệt nhé',
  'Is my loan pre-approved?',
  'Xin chào',
  'Cảm ơn bạn nhiều',
  'Liên hệ tôi qua 0912345678 để tư vấn về hạn mức',
  'Tiền nhàn rỗi nên làm gì?',
]

type Golden = { case_id: string; consent_active: boolean; case_state: CaseState; message: string; intent: string }

function chatCtx(sme: Sme, consentActive: boolean, caseState: CaseState): CustomerChatContext {
  return {
    profile: { id: sme.id, token: businessToken(sme.id), kind: kindOf(sme), sme },
    analysis: analyzeCase(sme, { products }),
    consentActive,
    caseState,
    draftText: null,
  }
}

/* ---------------------------------------------------------------- main */

const hkd = getHkd()
const smes = ['SME0001', 'SME0007', 'SME0009', 'SME1091'].map(getSme).concat([hkd])

for (const sme of smes) writeJson(`fixtures/cases/${sme.id}.json`, caseContext(sme))

const golden: Golden[] = []
for (const sme of smes) {
  const variants: [boolean, CaseState][] = [
    [true, 'PENDING_RM_REVIEW'],
    [true, 'RELEASED'],
    [false, 'PENDING_RM_REVIEW'],
  ]
  for (const [consentActive, caseState] of variants) {
    const ctx = chatCtx(sme, consentActive, caseState)
    const msgs = consentActive ? MESSAGES : MESSAGES.slice(0, 6)
    for (const message of msgs) {
      golden.push({ case_id: sme.id, consent_active: consentActive, case_state: caseState, message, intent: replyToCustomerMessage(message, ctx).intent })
    }
  }
}
writeJson('fixtures/golden_intents.json', golden)

const SCENARIOS: readonly { weeks: number; extra: number }[] = [
  { weeks: 1, extra: 0 },
  { weeks: 2, extra: 0 },
  { weeks: 4, extra: 0 },
  { weeks: 8, extra: 0 },
  { weeks: 12, extra: 0 },
  { weeks: 0, extra: 200_000_000 },
  { weeks: 2, extra: 1_500_000_000 },
  { weeks: 4, extra: 50_000_000 },
]
const WHATIF_MESSAGES: readonly string[] = [
  'Nếu khách trả chậm thêm 2 tuần thì tôi cần chuẩn bị bao nhiêu?',
  'Nếu khách trả chậm thêm 4 tuần thì sao?',
  'Nếu phát sinh thêm 200 triệu chi phí thì tôi cần bao nhiêu?',
  'Mô phỏng khách trả chậm 3 tuần và chi phí 1,5 tỷ',
  'Giả sử lùi hạn thu tiền thì sao?',
]
const scenarios = []
const whatIfMessages = []
for (const sme of smes) {
  for (const s of SCENARIOS) {
    const sim = whatIf(
      sme,
      { inflowShiftWeeks: s.weeks, cashDeltas: s.extra > 0 ? [{ week: 2, amount: -s.extra, label: 'Chi phí phát sinh mô phỏng' }] : [] },
      products,
    )
    scenarios.push({
      case_id: sme.id,
      inflow_shift_weeks: s.weeks,
      extra_cost_vnd: s.extra,
      expected: {
        need: sim.forecast.N,
        need_ceil: sim.forecast.nCeil,
        shortfall: sim.forecast.F,
        min_balance: sim.forecast.minB,
        min_week: sim.forecast.minWeek,
        balances: sim.forecast.B.slice(1),
      },
    })
  }
  const ctx = chatCtx(sme, true, 'PENDING_RM_REVIEW')
  for (const message of WHATIF_MESSAGES) {
    whatIfMessages.push({ case_id: sme.id, message, ts_reply_text: replyToCustomerMessage(message, ctx).text })
  }
}
writeJson('fixtures/golden_whatif.json', { scenarios, messages: whatIfMessages })

const ocr = OCR_DH_SME0001_01
writeJson('fixtures/ocr/DH-SME0001-01.json', {
  document_id: ocr.documentId,
  source_id: ocr.sourceId,
  counterparty_token: ocr.counterpartyToken,
  value_vnd: ocr.valueVnd,
  cost_vnd: ocr.costVnd,
  signed_date: ocr.signedDate,
  delivery_date: ocr.deliveryDate,
  collection_date: ocr.collectionDate,
  fields: ocr.fields.map((x) => ({ key: x.key, label: x.label, value: x.value, raw: x.raw, confidence: x.confidence, fact_id: x.factId })),
  reconciliation: { ap_id: ocr.reconciliation.apId, ap_amount: ocr.reconciliation.apAmount, note: ocr.reconciliation.note },
})

const NF = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })
const catalogue = [
  '# Danh mục sản phẩm tài trợ vốn lưu động (ảnh chụp 03/12/2026)',
  '',
  'Nguồn: backend/app/portfolio.json (25 sản phẩm). Lãi suất là dữ liệu minh hoạ, trừ các mục công bố có ngày. Thông tin chỉ để tham khảo; mọi quyết định cấp tín dụng do bộ phận thẩm định độc lập xem xét.',
  '',
]
for (const p of products) {
  catalogue.push(
    `## ${p.id} — ${p.name}`,
    '',
    `- Nhà cung cấp: ${p.lender}${p.simulated ? ' (mô phỏng)' : ''}; nhóm: ${groupLabel(p.group)}; phạm vi: ${p.scope === 'thi_truong' ? 'thị trường' : 'tư vấn VPBank'}; đối tượng: ${p.segment === 'doanh_nghiep' ? 'doanh nghiệp' : p.segment === 'ho_kinh_doanh' ? 'hộ kinh doanh' : 'doanh nghiệp và hộ kinh doanh'}.`,
    `- Lãi suất năm ${NF.format(p.rateMin * 100)}%–${NF.format(p.rateMax * 100)}%, phí ${NF.format(p.feePct * 100)}%, giải ngân ${p.disbursementDays} ngày, kỳ hạn tối đa ${p.maxTenorDays} ngày.`,
    `- Điều kiện: CIC tối đa nhóm ${p.maxCic}, hoạt động tối thiểu ${p.minMonths} tháng, tài sản bảo đảm: ${p.collateral}.`,
    `- Mô tả: ${sanitizeWording(p.description)}`,
    '',
  )
}
const catalogueFile = `${OUT}knowledge/san-pham.md`
mkdirSync(dirname(catalogueFile), { recursive: true })
writeFileSync(catalogueFile, catalogue.join('\n'))
console.log(`wrote ${catalogueFile.slice(ROOT.length)}`)
