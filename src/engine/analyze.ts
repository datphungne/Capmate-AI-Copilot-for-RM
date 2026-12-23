import { CATALOGUE } from '../data/catalogue'
import type { Product, Sme } from '../data/types'
import { REV_UNSECURED_CAP, indicativeCost, sizePlan } from './cost'
import { ASOF, addDays } from './dates'
import { FactStore, factId } from './facts'
import { computeForecast } from './forecast'
import { evaluateP08 } from './p08'
import { evaluateRules, inScope, overallState, registerRuleFacts } from './rules'
import { REGIMES, normalizeWeights, scoreComponents, selectRegime, weightedScore } from './scoring'
import { registerRepaymentInflow } from './repaymentInflow'
import { registerTurnaroundFacts } from './turnaround'
import { triage } from './triage'
import type {
  Decision,
  FactSource,
  Forecast,
  HeadlinePlan,
  P08Result,
  PlanRole,
  ProductEvaluation,
  RankingRow,
  RegimeId,
  Sizing,
  Stage1State,
  Triage,
  TriggerCode,
  WhatIfDeltas,
  Weights,
} from './types'
import { at, toVnd } from './units'
import { viDecimal, vndShort } from './text'
import type { CaseView } from './view'

export const ADVISORY_NOTICE = 'Advisory output only - not a credit approval decision'
export const MIN_PLAN_VND = 50_000_000
const STOCK_SOURCES: readonly string[] = ['tsbd_cung', 'hang_ton_hoac_tsbd']

export const DEFAULT_DELTAS: WhatIfDeltas = {
  inflowPct: 0,
  outflowPct: 0,
  inflowShiftWeeks: 0,
  openingCashDelta: 0,
  cashDeltas: [],
  bufferDays: 14,
  criticalDateShiftDays: 0,
  weights: null,
  uploadDocs: false,
  ocrVerified: true,
  stockCertified: false,
  repaymentDated: false,
}

export interface CaseAnalysis {
  caseId: string
  sme: Sme
  asof: string
  /** true when produced by whatIf() with non-default deltas */
  simulated: boolean
  deltas: WhatIfDeltas
  forecast: Forecast
  p08: P08Result
  regime: { id: RegimeId; label: string; labelVi: string; trigger: string }
  /** effective weights (regime or RM override, normalised) */
  weights: Weights
  docs: { verified: number; total: number; missing: readonly string[] }
  /** every catalogue product (25), in-scope flagged */
  products: readonly ProductEvaluation[]
  /** PRIMARY plans, ranked by Stage-2 score */
  ranking: readonly ProductEvaluation[]
  supplementary: readonly ProductEvaluation[]
  /** closest eligible VPBank alternative when #1 is not VPBank (market scope only) */
  vpbankAlt: { plan: ProductEvaluation | null; scoreDelta: number | null; blockedBy: string | null } | null
  headline: HeadlinePlan | null
  decision: Decision
  decisionReason: string
  triage: Triage
  facts: FactStore
  computeMs: number
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

function shiftInflows(src: readonly number[], weeks: number): number[] {
  const out = new Array<number>(26).fill(0)
  for (let k = 0; k < 26; k++) {
    const j = k - weeks
    if (j >= 0 && j < 26) out[k] = at(src, j)
  }
  return out
}

/** Build the VND working copy (thousand -> VND conversion happens here, once). */
export function buildView(sme: Sme, deltas: WhatIfDeltas, store?: FactStore): CaseView {
  const inflows = shiftInflows(sme.in26.map(toVnd), Math.round(deltas.inflowShiftWeeks)).map((x) => x * (1 + deltas.inflowPct / 100))
  const outflows = sme.out26.map((x) => toVnd(x) * (1 + deltas.outflowPct / 100))
  const criticalDate = sme.crit ? addDays(sme.crit, deltas.criticalDateShiftDays) : null
  const docsVerifiedRaw = sme.docs.filter((d) => d[1] === 1).length
  const missingDocs = deltas.uploadDocs ? [] : sme.docs.filter((d) => d[1] === 0).map((d) => d[0])
  const hasOrder = sme.so !== null
  const docsVerified = (deltas.uploadDocs ? sme.docs.length : docsVerifiedRaw) + (hasOrder && deltas.ocrVerified ? 1 : 0)
  const docsTotal = sme.docs.length + (hasOrder ? 1 : 0)
  const forecast = computeForecast(
    {
      caseId: sme.id,
      openingCash: toVnd(sme.cash) + deltas.openingCashDelta,
      inflows,
      outflows,
      opexMonthly: toVnd(sme.oxm),
      bufferDays: deltas.bufferDays,
      criticalDate,
      cashDeltas: deltas.cashDeltas,
    },
    store,
  )
  return {
    caseId: sme.id,
    sme,
    opening: toVnd(sme.cash) + deltas.openingCashDelta,
    inflows,
    outflows,
    opexMonthly: toVnd(sme.oxm),
    revenue: toVnd(sme.rev),
    freeLimit: toVnd(sme.limf),
    confirmedAr: toVnd(sme.conf),
    orderCost: toVnd(sme.ordc),
    orderValue: sme.so ? toVnd(sme.so.v) : 0,
    exportDocs: toVnd(sme.expv),
    marketplacePending: toVnd(sme.san),
    collateralValue: toVnd(sme.colv),
    debt: toVnd(sme.debt),
    docsVerified,
    docsTotal,
    missingDocs,
    hasOrder,
    ocrVerified: deltas.ocrVerified,
    stockCertified: deltas.stockCertified,
    repaymentDated: deltas.repaymentDated,
    criticalDate,
    deltas,
    forecast,
  }
}

function sourceTier(v: CaseView, p: Product): FactSource {
  switch (p.source) {
    case 'don_hang':
      return v.ocrVerified ? 'Tier B' : 'Tier C'
    case 'khoan_phai_thu':
    case 'chung_tu_xuat':
      return 'Tier B'
    case 'tsbd_cung':
    case 'hang_ton_hoac_tsbd':
      return v.sme.col === 'hang_ton' && !v.stockCertified ? 'Tier C' : 'Tier A'
    default:
      return 'Tier A'
  }
}

function roleOf(p: Product): PlanRole {
  return p.source === 'han_muc_hien_huu' || p.simulated ? 'SUPPLEMENTARY' : 'PRIMARY'
}

function stage1(
  v: CaseView,
  p: Product,
  rulesOverall: 'PASS' | 'FAIL' | 'UNKNOWN',
  sizing: Sizing | null,
  p08: P08Result,
  scoped: boolean,
): { state: Stage1State; notes: string[]; late: boolean } {
  const notes: string[] = []
  if (!scoped) return { state: 'BLOCKED', notes: ['Ngoài phạm vi tư vấn (A01)'], late: false }
  if (rulesOverall === 'FAIL') return { state: 'BLOCKED', notes: ['Không đạt điều kiện vay'], late: false }
  if (p08.triggered) return { state: 'BLOCKED', notes: ['P08 DO_NOT_BORROW: khoá toàn bộ đề xuất tín dụng'], late: false }
  if (!sizing) return { state: 'BLOCKED', notes: ['Không có nhu cầu vốn bổ sung (N = 0)'], late: false }
  if (sizing.q < MIN_PLAN_VND) return { state: 'BLOCKED', notes: ['Số tiền tính được dưới 50 triệu'], late: false }

  let conditional = false
  const late = sizing.p06 === 'FAIL'
  if (late) {
    conditional = true
    notes.push(`P06: giải ngân ${sizing.disbursementDays} ngày vượt slack ${v.forecast.slackDays ?? 0} ngày (trễ)`)
  }
  if (rulesOverall === 'UNKNOWN') {
    conditional = true
    notes.push('Còn điều kiện vay chưa kiểm tra được, cần bổ sung giấy tờ')
  }
  const dated = sizing.datedRepayment !== null || v.repaymentDated || (v.forecast.recoveryWeek !== null && v.forecast.recoveryWeek <= 20)
  if (!dated) {
    conditional = true
    notes.push('Nguồn trả nợ chỉ dựa trên dòng tiền tuần 21 trở đi, chưa có chứng từ có ngày')
  }
  const relyOnStock =
    v.sme.col === 'hang_ton' &&
    !v.stockCertified &&
    (STOCK_SOURCES.includes(p.source) || (p.id === 'P-VPB-REV' && sizing.q > REV_UNSECURED_CAP))
  if (relyOnStock) {
    conditional = true
    notes.push('Hạn mức dựa trên hàng tồn kho chưa được chứng nhận')
  }
  if (sizing.useDays > 1.5 * sizing.tenorDays) {
    conditional = true
    notes.push(`Thời gian dùng vốn ${sizing.useDays} ngày vượt 1,5 lần kỳ hạn ${sizing.tenorDays} ngày`)
  }
  if (conditional) return { state: 'CONDITIONAL', notes, late }
  if (sizing.cover >= 0.7) return { state: 'COMPLETE', notes, late }
  notes.push(`Chỉ đủ ${viDecimal(sizing.cover * 100, 1)}% số vốn cần (dưới 70%)`)
  return { state: 'PARTIAL', notes, late }
}

function evaluateProduct(v: CaseView, p: Product, p08: P08Result, weights: Weights, store: FactStore): ProductEvaluation {
  const sme = v.sme
  const scoped = inScope(sme, p)
  const rules = evaluateRules(v, p)
  if (scoped) registerRuleFacts(store, rules)
  const overall = overallState(rules)
  const block = rules.find((r) => r.state === 'FAIL') ?? null
  const role = roleOf(p)
  const wantSizing = scoped && overall !== 'FAIL' && !p08.triggered
  const sizing = wantSizing ? sizePlan(v, p) : null
  const s1 = stage1(v, p, overall, sizing, p08, scoped)

  let score = null as ProductEvaluation['score']
  const ids: string[] = []
  if (sizing) {
    const debtService = (v.debt * sme.limr) / 12
    const comp = scoreComponents({
      cost: sizing.cost,
      q: sizing.q,
      slackDays: v.forecast.slackDays,
      settlementDays: sizing.disbursementDays,
      freeCash: v.forecast.b26,
      debtServiceMonthly: debtService,
      verifiedDocs: v.docsVerified,
      totalDocs: v.docsTotal,
    })
    score = { ...comp, score: weightedScore(comp, weights) }
    const tier = sourceTier(v, p)
    const base = [sme.id, p.id] as const
    const put = (suffix: string, value: number | string, unit: Parameters<FactStore['put']>[2], label: string, formula?: string) => {
      const id = factId(...base, suffix)
      store.put(id, value, unit, `${p.id}: ${label}`, tier, formula)
      ids.push(id)
    }
    put('Q', sizing.q, 'VND', 'Số tiền rút (draw q)', 'q = min(N, hạn mức catalogue, tỷ lệ ứng trước × nguồn xác minh)')
    put('RATE', sizing.ratePct, 'ratio', 'Lãi suất năm áp dụng', 'r = r_min + hệ số CIC × (r_max - r_min)')
    put('DAYS', sizing.useDays, 'days', 'Số ngày dùng vốn d', 'ngày thu dự kiến - 03/12/2026 - ngày giải ngân')
    put('COST', Math.round(sizing.cost), 'VND', 'Chi phí ước tính', 'q × r × (d / 365) + q × phí%')
    put('COVER', Math.round(sizing.cover * 10000) / 10000, 'ratio', 'Tỷ lệ phủ nhu cầu N', 'q / N')
    put('DISB', sizing.disbursementDays, 'days', 'Số ngày giải ngân', 'theo danh mục sản phẩm')
    put('SCORE', score.score, 'score', 'Điểm Stage 2', '100 × (w_C·C + w_T·T + w_R·R + w_E·E)')
  }
  return {
    productId: p.id,
    name: p.name,
    lender: p.lender,
    isVpbank: p.isVpbank,
    simulated: p.simulated,
    inScope: scoped,
    rules,
    overall,
    block,
    role,
    stage1: s1.state,
    stage1Notes: s1.notes,
    late: s1.late,
    sizing,
    score,
    rank: null,
    factIds: ids,
  }
}

function byScore(a: ProductEvaluation, b: ProductEvaluation): number {
  const sa = a.score?.score ?? 0
  const sb = b.score?.score ?? 0
  if (sb !== sa) return sb - sa
  const ca = a.sizing?.cost ?? Infinity
  const cb = b.sizing?.cost ?? Infinity
  if (ca !== cb) return ca - cb
  return a.productId < b.productId ? -1 : 1
}

function isRankable(e: ProductEvaluation): boolean {
  return e.inScope && e.overall !== 'FAIL' && e.stage1 !== 'BLOCKED' && e.sizing !== null && e.score !== null
}

/** Limits the client already holds. They are drawn first, and the main loan only covers what is left of N. */
export const EXISTING_LIMIT_IDS: readonly string[] = ['P-EXIST', 'P-VPB-LIMIT']

function buildHeadline(v: CaseView, ranking: readonly ProductEvaluation[], supp: readonly ProductEvaluation[], products: readonly Product[]): HeadlinePlan | null {
  const f = v.forecast
  const exist = supp.find((s) => EXISTING_LIMIT_IDS.includes(s.productId) && s.sizing && s.overall !== 'FAIL')
  const main = ranking.find((r) => r.stage1 === 'COMPLETE') ?? ranking.find((r) => r.stage1 === 'PARTIAL') ?? ranking[0]
  const components: HeadlinePlan['components'][number][] = []
  let drawn = 0
  if (exist?.sizing && exist.sizing.q > 0) {
    components.push({ productId: exist.productId, q: exist.sizing.q, cost: exist.sizing.cost, costPctOfQ: exist.sizing.costPctOfQ })
    drawn = exist.sizing.q
  }
  let mainQGross = 0
  if (main?.sizing) {
    const p = products.find((x) => x.id === main.productId)
    mainQGross = main.sizing.q
    const qNet = Math.min(main.sizing.capacity, Math.max(0, f.N - drawn))
    if (p && qNet > 0) {
      const cost = indicativeCost(qNet, main.sizing.ratePct, main.sizing.useDays, main.sizing.feePct)
      components.push({ productId: main.productId, q: qNet, cost, costPctOfQ: cost / qNet })
    }
  }
  if (components.length === 0) return null
  return {
    components,
    totalQ: components.reduce((a, c) => a + c.q, 0),
    totalCost: components.reduce((a, c) => a + c.cost, 0),
    mainQGross,
  }
}

function decide(
  f: Forecast,
  p08: P08Result,
  tri: Triage,
  ranking: readonly ProductEvaluation[],
  products: readonly ProductEvaluation[],
  headline: HeadlinePlan | null,
): { decision: Decision; reason: string } {
  if (f.N <= 0) return { decision: 'NO_ACTION', reason: 'Tiền đủ dùng trong 26 tuần tới, chưa cần thêm vốn.' }
  if (p08.triggered)
    return {
      decision: 'DO_NOT_BORROW',
      reason: `Lãi gộp đang thấp hơn chi phí ${viDecimal(Math.abs(p08.marginGap * 100), 1)} điểm phần trăm, và số vốn cần ${vndShort(f.N)} lớn hơn một tháng chi phí (${vndShort(p08.opexMonthly)}). Vay thêm lúc này chỉ để bù lỗ.`,
    }
  const complete = ranking.find((r) => r.stage1 === 'COMPLETE')
  if (complete) return { decision: 'BORROW', reason: `${complete.name} (${complete.lender}) đủ điều kiện và đứng đầu với ${viDecimal(complete.score?.score ?? 0, 2)} điểm.` }
  if (f.F === 0) return { decision: 'BUFFER_ONLY', reason: 'Tiền không âm nhưng có lúc xuống dưới mức an toàn. Nên dùng hạn mức đang có để bù.' }
  const partial = ranking.find((r) => r.stage1 === 'PARTIAL')
  if (partial && headline && headline.components.length >= 2 && headline.totalQ / f.N >= 0.7)
    return { decision: 'COMBINED', reason: `Kết hợp ${headline.components.map((c) => c.productId).join(' và ')}, đủ ${Math.round((headline.totalQ / f.N) * 100)}% số vốn cần.` }
  if (ranking.some((r) => r.stage1 === 'CONDITIONAL' || r.stage1 === 'PARTIAL'))
    return { decision: 'CONDITIONAL', reason: 'Đã có phương án, nhưng khách cần bổ sung giấy tờ hoặc trả lời thêm câu hỏi.' }
  if (tri.route === 'NON_CREDIT_ONLY') return { decision: 'NON_CREDIT', reason: 'Khách đang có nợ xấu hoặc nợ quá hạn, nên chỉ tư vấn cách không cần vay.' }
  if (products.some((p) => p.inScope && p.overall === 'UNKNOWN')) return { decision: 'INSUFFICIENT_DATA', reason: 'Chưa đủ dữ liệu để kiểm tra điều kiện vay.' }
  return { decision: 'NO_FEASIBLE_PLAN', reason: 'Chưa có sản phẩm nào khách đủ điều kiện vay.' }
}

export interface AnalyzeOptions {
  deltas?: Partial<WhatIfDeltas>
  products?: readonly Product[]
  /** event-driven triggers (T04, T07, T08) */
  events?: readonly TriggerCode[]
  simulated?: boolean
}

/**
 * Full deterministic analysis of one case (forecast -> Appendix A -> Stage 1 -> Stage 2 -> decision).
 * Pure and synchronous, no LLM calls. All amounts in VND. Every number is registered in `result.facts`.
 */
export function analyzeCase(sme: Sme, opts: AnalyzeOptions = {}): CaseAnalysis {
  const t0 = nowMs()
  const deltas: WhatIfDeltas = { ...DEFAULT_DELTAS, ...opts.deltas }
  const products = opts.products ?? CATALOGUE
  const store = new FactStore(sme.id)
  const v = buildView(sme, deltas, store)
  const f = v.forecast
  const p08 = evaluateP08(sme, v.opexMonthly, f, store)
  registerTurnaroundFacts({ sme, forecast: f, p08 }, store)
  registerRepaymentInflow(sme.id, f, v.inflows, store)

  const regimeId = selectRegime({ slackDays: f.slackDays, firstNegWeek: f.firstNegWeek, missingDocs: v.missingDocs.length, hkd: sme.hkd === 1 })
  const regime = REGIMES[regimeId]
  const weights = deltas.weights ? normalizeWeights(deltas.weights) : regime.weights
  store.put(factId(sme.id, 'REGIME'), regime.label, 'text', 'Chế độ trọng số (regime)', 'Tier A', regime.trigger)
  ;(['C', 'T', 'R', 'E'] as const).forEach((k) => store.put(factId(sme.id, 'W', k), weights[k], 'ratio', `Trọng số w_${k}`, 'Tier A'))
  store.put(factId(sme.id, 'E'), v.docsTotal > 0 ? v.docsVerified / v.docsTotal : 0, 'ratio', `Bằng chứng xác minh ${v.docsVerified}/${v.docsTotal}`, 'Tier A', 'E = hồ sơ đã xác minh / tổng hồ sơ')

  const evals = products.map((p) => evaluateProduct(v, p, p08, weights, store))
  const rankable = evals.filter((e) => e.role === 'PRIMARY' && isRankable(e)).sort(byScore)
  const rankMap = new Map(rankable.map((e, i) => [e.productId, i + 1]))
  const all = evals.map((e) => (rankMap.has(e.productId) ? { ...e, rank: rankMap.get(e.productId) ?? null } : e))
  const ranking = rankable.map((e) => all.find((x) => x.productId === e.productId) ?? e)
  const supplementary = all.filter((e) => e.role === 'SUPPLEMENTARY' && isRankable(e)).sort(byScore)

  let vpbankAlt: CaseAnalysis['vpbankAlt'] = null
  const top = ranking[0]
  if (sme.sc === 'm' && top && !top.isVpbank) {
    const alt = ranking.find((r) => r.isVpbank) ?? null
    const rev = all.find((e) => e.productId === 'P-VPB-REV')
    vpbankAlt = {
      plan: alt,
      scoreDelta: alt && top.score && alt.score ? Math.round((alt.score.score - top.score.score) * 100) / 100 : null,
      blockedBy: alt ? null : rev?.block ? `${rev.block.rule}: ${rev.block.reason}` : null,
    }
  }

  const headline = f.N > 0 && !p08.triggered ? buildHeadline(v, ranking, supplementary, products) : null
  if (headline) {
    const main = headline.components[headline.components.length - 1]
    store.put(factId(sme.id, 'HEAD', 'Q'), headline.totalQ, 'VND', 'Tổng số tiền rút của phương án đề xuất', 'Tier A', 'Σ q các thành phần (hạn mức sẵn có trước)')
    store.put(factId(sme.id, 'HEAD', 'COST'), Math.round(headline.totalCost), 'VND', 'Tổng chi phí ước tính của phương án đề xuất', 'Tier A', 'Σ q × r × d/365 + q × phí%')
    if (main) {
      store.put(factId(sme.id, 'HEAD', 'QNET'), main.q, 'VND', `${main.productId}: số tiền ròng sau khi trừ phần rút hạn mức sẵn có`, 'Tier A', 'q_ròng = N - q hạn mức sẵn có')
      store.put(factId(sme.id, 'HEAD', 'COSTNET'), Math.round(main.cost), 'VND', `${main.productId}: chi phí ước tính của số tiền ròng`, 'Tier A', 'q_ròng × r × d/365 + q_ròng × phí%')
    }
  }
  const tri = triage(sme, f, p08, opts.events ?? [])
  const { decision, reason } = decide(f, p08, tri, ranking, all, headline)
  store.put(factId(sme.id, 'DECISION'), decision, 'text', 'Nhãn quyết định', 'Tier A', reason)

  return {
    caseId: sme.id,
    sme,
    asof: ASOF,
    simulated: opts.simulated ?? false,
    deltas,
    forecast: f,
    p08,
    regime: { id: regimeId, label: regime.label, labelVi: regime.labelVi, trigger: regime.trigger },
    weights,
    docs: { verified: v.docsVerified, total: v.docsTotal, missing: v.missingDocs },
    products: all,
    ranking,
    supplementary,
    vpbankAlt,
    headline,
    decision,
    decisionReason: reason,
    triage: tri,
    facts: store,
    computeMs: nowMs() - t0,
  }
}

/** Synchronous What-If (BR-RANK-01, <1 s p95, 0 LLM). Result is labelled `simulated: true`. */
export function whatIf(sme: Sme, deltas: Partial<WhatIfDeltas>, products?: readonly Product[]): CaseAnalysis {
  return analyzeCase(sme, { deltas, simulated: true, ...(products ? { products } : {}) })
}

/** The BRD "10-day later Urgent Counterfactual": critical date moved 10 days earlier. */
export function urgentCounterfactual(sme: Sme, days = 10): CaseAnalysis {
  const slack = sme.crit ? Math.max(0, (new Date(`${sme.crit}T00:00:00Z`).getTime() - new Date(`${ASOF}T00:00:00Z`).getTime()) / 86_400_000) : 0
  return whatIf(sme, { criticalDateShiftDays: -Math.min(days, slack) })
}

/** Rows of the ranking table (BRD 4.2), primary ranked first, then supplementary. */
export function rankingTable(a: CaseAnalysis): RankingRow[] {
  const toRow = (e: ProductEvaluation): RankingRow | null =>
    e.sizing && e.score
      ? {
          rank: e.rank,
          productId: e.productId,
          stage1: e.stage1,
          q: e.sizing.q,
          coverPct: e.sizing.cover,
          ratePct: e.sizing.ratePct,
          feePct: e.sizing.feePct,
          disbursementDays: e.sizing.disbursementDays,
          cost: e.sizing.cost,
          costPctOfQ: e.sizing.costPctOfQ,
          score: e.score.score,
          late: e.late,
          role: e.role,
        }
      : null
  return [...a.ranking, ...a.supplementary].map(toRow).filter((r): r is RankingRow => r !== null)
}

/** Lightweight batch scan used by the 06:00 triage queue (no per-product evaluation). */
export function quickTriage(sme: Sme, events: readonly TriggerCode[] = []): { forecast: Forecast; p08: P08Result; triage: Triage } {
  const v = buildView(sme, DEFAULT_DELTAS)
  const p08 = evaluateP08(sme, v.opexMonthly, v.forecast)
  return { forecast: v.forecast, p08, triage: triage(sme, v.forecast, p08, events) }
}

