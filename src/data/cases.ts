import type { CaseAnalysis } from '../engine/analyze'
import { OVERHEAD_PP, REPRICE_PP } from '../engine/turnaround'
import { toVnd } from '../engine/units'
import type { FactSource, FactUnit } from '../engine/types'
import type { Sme } from './types'

/**
 * Curated narrative content for the four demo cases of the BRD (4.2, 5.5, UC-02..UC-05).
 * Names are tokenised (BIZ_xxxx): no real company names, tax IDs, accounts or phones appear anywhere.
 * All money is VND. Figures are copied from the BRD and cross-checked by scripts/verify-engine.ts.
 */

export type DemoCaseId = 'SME0009' | 'SME1091' | 'SME0007' | 'SME0001'
export const DEMO_CASE_IDS: readonly DemoCaseId[] = ['SME0009', 'SME1091', 'SME0007', 'SME0001']

export const ADVISORY_DISCLAIMER = 'Advisory output only - not a credit approval decision'
export const BLOCKED_PHRASES: readonly string[] = ['approved', 'pre-approved', 'guaranteed loan', 'committed disbursement']

export function isDemoCase(id: string): id is DemoCaseId {
  return (DEMO_CASE_IDS as readonly string[]).includes(id)
}

/** Deterministic PII-safe business token, e.g. `BIZ_7F3A`. Demo cases use fixed tokens. */
const FIXED_TOKENS = {} as Record<DemoCaseId, string>

export function businessToken(id: string): string {
  if (isDemoCase(id)) return FIXED_TOKENS[id]
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return `BIZ_${(h & 0xffff).toString(16).toUpperCase().padStart(4, '0')}`
}

/** A piece of narrative text; segments with `factId` render as a number with a provenance chip. */
export interface TextSegment {
  text: string
  factId?: string
}

export interface ClarifyingQuestion {
  id: string
  text: string
  /** why it matters (H2: shifts decision, N >= 10% or #1 option) */
  why: string
  impact: 'DECISION' | 'N_GE_10PCT' | 'TOP_OPTION'
  answerType: 'choice' | 'text' | 'date' | 'upload'
  options?: readonly string[]
  /** conservative baseline applied when the customer does not reply (H2) */
  defaultIfNoReply: string
  factIds: readonly string[]
}

export interface NonCreditLever {
  id: string
  title: string
  description: string
  /** estimated monthly cash effect, VND (0 for one-off levers) */
  monthlyEffect: number
  oneOffEffect: number
  /** scenario assumptions are simulated, never forecasts */
  isScenario: boolean
  factIds: readonly string[]
}

export interface ArConflict {
  /** conservative figure used by the engine (locked) */
  confirmed: number
  open: number
  flagged: number
  overdue: number
  overdueItems: readonly { invoiceId: string; amount: number }[]
  lockRule: string
}

export interface DemoCase {
  id: DemoCaseId
  token: string
  /** Vietnamese segment line without any real name */
  segment: string
  scopeLabel: 'Thị trường' | 'VPBank'
  tagline: string
  headline: readonly TextSegment[]
  questions: readonly ClarifyingQuestion[]
  levers: readonly NonCreditLever[]
  arConflict: ArConflict | null
  /** invoice ids of the overdue receivables that drive T06 */
  keyDocIds: readonly string[]
}

const seg = (text: string, factId?: string): TextSegment => (factId ? { text, factId } : { text })

const SME0009_Q: readonly ClarifyingQuestion[] = [
  {
    id: 'Q-SME0009-1',
    text: 'Danh sách hàng tồn kho trị giá 15,16 tỷ có được kiểm kê và chứng nhận để làm tài sản bảo đảm không?',
    why: 'Hàng tồn chưa được chứng nhận nên chưa tính vào số vay được. Có chứng nhận thì phương án hạng 1 có thể thay đổi.',
    impact: 'TOP_OPTION',
    answerType: 'upload',
    defaultIfNoReply: 'Tạm chưa tính hàng tồn vào số vay được.',
    factIds: ['F-SME0009-N'],
  },
  {
    id: 'Q-SME0009-2',
    text: 'Trong 11,838 tỷ công nợ đang mở, 7,18 tỷ bị gắn cờ: bên mua nào đã xác nhận và ngày thu tiền dự kiến là khi nào?',
    why: 'Cần biết chắc ngày thu tiền để xác định nguồn trả nợ. Có ngày thu thì phương án có thể đủ điều kiện.',
    impact: 'DECISION',
    answerType: 'text',
    defaultIfNoReply: 'Không tính công nợ chưa xác nhận vào dự báo tiền vào.',
    factIds: ['F-SME0009-REC'],
  },
  {
    id: 'Q-SME0009-3',
    text: 'Khi nào khách hàng bổ sung tờ khai thuế 12 tháng và sao kê tài khoản thanh toán 12 tháng?',
    why: 'Đang thiếu 2 giấy tờ nên cách chấm điểm nghiêng về bằng chứng. Gửi đủ thì điểm xếp hạng sẽ thay đổi.',
    impact: 'TOP_OPTION',
    answerType: 'date',
    defaultIfNoReply: 'Giữ cách chấm điểm hiện tại và ghi nhận hồ sơ còn thiếu.',
    factIds: ['F-SME0009-E'],
  },
]

const SME1091_Q: readonly ClarifyingQuestion[] = [
  {
    id: 'Q-SME1091-1',
    text: 'Hai hoá đơn quá hạn AR-SME1091-0049 (2,882 tỷ) và AR-SME1091-0053 (2,247 tỷ) có kế hoạch thu cụ thể không?',
    why: 'Tổng quá hạn 5,129 tỷ; nếu thu sớm, số vốn cần giảm trên 10% và phương án hạng 1 có thể thay đổi.',
    impact: 'N_GE_10PCT',
    answerType: 'text',
    defaultIfNoReply: 'Không tính khoản quá hạn vào tiền vào, giữ số vốn cần như hiện tại.',
    factIds: ['F-SME1091-N', 'F-SME1091-CONF'],
  },
  {
    id: 'Q-SME1091-2',
    text: 'Bên mua nào đã xác nhận công nợ 5,519 tỷ và có chấp nhận chuyển nhượng khoản phải thu cho bao thanh toán không?',
    why: 'P-VPB-FACT chỉ được tính trên công nợ được bên mua xác nhận (5,519 tỷ), không dùng 25,159 tỷ công nợ đang mở.',
    impact: 'TOP_OPTION',
    answerType: 'choice',
    options: ['Bên mua đồng ý', 'Bên mua chưa trả lời', 'Bên mua từ chối'],
    defaultIfNoReply: 'Chỉ tính 5,519 tỷ đã xác nhận; ứng được tối đa 80% số này.',
    factIds: ['F-SME1091-CONF'],
  },
  {
    id: 'Q-SME1091-3',
    text: 'Khi nào bổ sung giấy chứng nhận đăng ký doanh nghiệp và tờ khai thuế 12 tháng?',
    why: 'Đang thiếu giấy tờ nên cách chấm điểm nghiêng về bằng chứng. Gửi đủ thì điểm sẽ thay đổi. Hạn trả 19/12/2026 không đổi.',
    impact: 'DECISION',
    answerType: 'upload',
    defaultIfNoReply: 'Giữ cách chấm điểm hiện tại và hạn trả 19/12/2026.',
    factIds: ['F-SME1091-E', 'F-SME1091-SLACK'],
  },
]

const SME1091_AR: ArConflict = {
  confirmed: 5_519_000_000,
  open: 25_159_000_000,
  flagged: 24_455_000_000,
  overdue: 5_129_000_000,
  overdueItems: [
    { invoiceId: 'AR-SME1091-0049', amount: 2_882_000_000 },
    { invoiceId: 'AR-SME1091-0053', amount: 2_247_000_000 },
  ],
  lockRule: 'Chỉ dùng 5,519 tỷ công nợ đã xác nhận, không cộng công nợ đang mở vào tiền vào dự kiến.',
}

/** Overdue AR of SME0009 / SME0007 are shown through their own narrative; only SME1091 has the conflict panel. */
export const CASES: Record<DemoCaseId, DemoCase> = {
  SME0009: {
    id: 'SME0009',
    token: FIXED_TOKENS.SME0009,
    segment: '',
    scopeLabel: 'Thị trường',
    tagline: '',
    headline: [
      seg('Bạn cần thêm '),
      seg('5,305 tỷ', 'F-SME0009-N'),
      seg(' trước ngày '),
      seg('25/12/2026', 'F-SME0009-CRIT'),
      seg('.\n\nNên dùng trước '),
      seg('208,63 triệu', 'F-SME0009-P-EXIST-Q'),
      seg(' còn lại trong hạn mức Vietcombank, lãi 12,02%/năm. Phần còn lại '),
      seg('5,097 tỷ', 'F-SME0009-HEAD-QNET'),
      seg(' đang so sánh hai lựa chọn: P-MB-WC của MB cần '),
      seg('10 ngày', 'F-SME0009-P-MB-WC-DISB'),
      seg(' để giải ngân, P-VPB-REV của VPBank cần '),
      seg('8 ngày', 'F-SME0009-P-VPB-REV-DISB'),
      seg('.\n\nChưa thể chốt cho đến khi danh sách hàng tồn được chứng nhận và có ngày thu tiền cụ thể.'),
    ],
    questions: SME0009_Q,
    levers: [],
    arConflict: null,
    keyDocIds: [],
  },
  SME1091: {
    id: 'SME1091',
    token: FIXED_TOKENS.SME1091,
    segment: '',
    scopeLabel: 'Thị trường',
    tagline: '',
    headline: [
      seg('Bạn nên dùng trước '),
      seg('134,26 triệu', 'F-SME1091-P-VPB-LIMIT-Q'),
      seg(' còn lại trong hạn mức VPBank (P-VPB-LIMIT).\n\nSau đó có thể ứng '),
      seg('3,900 tỷ', 'F-SME1091-HEAD-QNET'),
      seg(' từ công nợ khách hàng (P-VPB-FACT). Tổng chi phí ước tính của cả hai khoản '),
      seg('115,11 triệu', 'F-SME1091-HEAD-COST'),
      seg('. Khoản ứng công nợ dùng trong '),
      seg('66 ngày', 'F-SME1091-P-VPB-FACT-DAYS'),
      seg(', đến 11/02/2027.\n\nHạn trả 19/12/2026 vẫn giữ nguyên. Chỉ tính 5,519 tỷ công nợ đã được bên mua xác nhận.'),
      seg(`\n\n${ADVISORY_DISCLAIMER}.`),
    ],
    questions: SME1091_Q,
    levers: [],
    arConflict: SME1091_AR,
    keyDocIds: ['AR-SME1091-0049', 'AR-SME1091-0053'],
  },
  SME0007: {
    id: 'SME0007',
    token: FIXED_TOKENS.SME0007,
    segment: '',
    scopeLabel: 'Thị trường',
    tagline: '',
    headline: [
      seg('Lúc này bạn chưa nên vay thêm.\n\nLãi gộp trừ chi phí vận hành đang là '),
      seg('-9,90 điểm phần trăm', 'F-SME0007-P08'),
      seg('. Số tiền còn thiếu '),
      seg('3,348 tỷ', 'F-SME0007-N'),
      seg(' lớn hơn một tháng chi phí, nên tiền vay sẽ chỉ dùng để bù lỗ.'),
    ],
    questions: [],
    levers: [],
    arConflict: null,
    keyDocIds: ['AR-SME0007-0054'],
  },
  SME0001: {
    id: 'SME0001',
    token: FIXED_TOKENS.SME0001,
    segment: '',
    scopeLabel: 'Thị trường',
    tagline: '',
    headline: [
      seg('Bạn cần thêm '),
      seg('3,828 tỷ', 'F-SME0001-P-BIDV-PO-Q'),
      seg(' trước ngày '),
      seg('23/12/2026', 'F-SME0001-CRIT'),
      seg(' để trả nhà cung cấp.\n\nNên dùng trước '),
      seg('130,19 triệu', 'F-SME0001-P-EXIST-Q'),
      seg(' còn lại trong hạn mức ACB, chi phí '),
      seg('4,17 triệu', 'F-SME0001-P-EXIST-COST'),
      seg('. Phần còn thiếu '),
      seg('3,698 tỷ', 'F-SME0001-HEAD-QNET'),
      seg(' có thể vay theo hợp đồng đã ký tại BIDV (P-BIDV-PO). Khoản này trả bằng tiền hợp đồng DH-SME0001-01: '),
      seg('6,635 tỷ', 'F-SME0001-DOC-VALUE'),
      seg(', dự kiến thu ngày '),
      seg('08/03/2027', 'F-SME0001-DOC-COLLECT'),
      seg('. Hồ sơ cần nộp trước ngày '),
      seg('09/12/2026', 'F-SME0001-FILEBY'),
      seg('.\n\nNếu muốn vay tại VPBank, sản phẩm P-VPB-REV đạt '),
      seg('84,69', 'F-SME0001-P-VPB-REV-SCORE'),
      seg(' điểm, thấp hơn 2,01 điểm, và cho vay tối đa '),
      seg('2,00 tỷ', 'F-SME0001-P-VPB-REV-Q'),
      seg('. Muốn vay nhiều hơn thì cần tài sản hoặc hàng tồn làm bảo đảm, hoặc đăng ký P-VPB-PO.'),
      seg(`\n\n${ADVISORY_DISCLAIMER}.`),
    ],
    questions: [],
    levers: [],
    arConflict: null,
    keyDocIds: ['DH-SME0001-01', 'AP-SME0001-0037'],
  },
}

export type DemoCaseMetadata = Pick<DemoCase, 'id' | 'token' | 'segment' | 'scopeLabel' | 'tagline' | 'keyDocIds'>

/** Non-AI case metadata is loaded from PostgreSQL before the UI renders. */
export function hydrateDemoCaseMetadata(records: readonly DemoCaseMetadata[]): void {
  for (const record of records) {
    if (!isDemoCase(record.id)) continue
    FIXED_TOKENS[record.id] = record.token
    Object.assign(CASES[record.id], record)
  }
  for (const id of DEMO_CASE_IDS) if (!FIXED_TOKENS[id]) throw new Error(`Missing demo case metadata: ${id}`)
}

/**
 * Three concrete non-credit levers for a DO_NOT_BORROW case (UC-04). Effects are derived from the SME record
 * (thousand VND -> VND via toVnd) and flagged as scenario estimates, not forecasts.
 */
export function nonCreditLevers(sme: Sme): readonly NonCreditLever[] {
  const monthlyRevenue = toVnd(sme.rev) / 12
  return [
    {
      id: 'LEVER-REPRICE',
      title: 'Điều chỉnh biểu giá dịch vụ',
      description: `Tăng giá để lãi gộp thêm ${REPRICE_PP * 100} điểm phần trăm, bắt đầu từ các tuyến đang lãi thấp nhất.`,
      monthlyEffect: Math.round(monthlyRevenue * REPRICE_PP),
      oneOffEffect: 0,
      isScenario: true,
      factIds: [`F-${sme.id}-P08`],
    },
    {
      id: 'LEVER-OVERHEAD',
      title: 'Cắt giảm chi phí chung',
      description: `Bớt chi phí ${OVERHEAD_PP * 100} điểm phần trăm doanh thu: thuê kho, nhiên liệu, các hợp đồng dịch vụ trùng nhau.`,
      monthlyEffect: Math.round(monthlyRevenue * OVERHEAD_PP),
      oneOffEffect: 0,
      isScenario: true,
      factIds: [`F-${sme.id}-P08`],
    },
    {
      id: 'LEVER-COLLECT',
      title: 'Thu công nợ quá hạn',
      description: 'Đòi đại lý trả khoản quá hạn trong 2 tuần. Đây là tiền của bạn, không phải đi vay.',
      monthlyEffect: 0,
      oneOffEffect: toVnd(sme.od.a),
      isScenario: false,
      factIds: [`F-${sme.id}-N`],
    },
  ]
}

/** Register curated facts (contract OCR, AR conflict, filing deadline, lever values) in a case fact store. */
export function registerCaseFacts(a: CaseAnalysis): CaseAnalysis {
  const id = a.caseId
  const put = (suffix: string, value: number | string, unit: FactUnit, label: string, source: FactSource, formula?: string) => {
    a.facts.put(`F-${id}-${suffix}`, value, unit, label, source, formula)
  }
  if (id === 'SME0001') {
    put('DOC-VALUE', OCR_DH_SME0001_01.valueVnd, 'VND', 'Giá trị hợp đồng DH-SME0001-01', 'Tier B', 'OCR trong vùng cách ly, RM xác nhận')
    put('DOC-COST', OCR_DH_SME0001_01.costVnd, 'VND', 'Chi phí thực hiện hợp đồng DH-SME0001-01', 'Tier B', 'Đối chiếu AP-SME0001-0037')
    put('DOC-COLLECT', '08/03/2027', 'date', 'Ngày thu tiền hợp đồng DH-SME0001-01', 'Tier B', 'OCR trong vùng cách ly, RM xác nhận')
    put('DOC-DELIVERY', '26/02/2027', 'date', 'Ngày giao hàng hợp đồng DH-SME0001-01', 'Tier B')
    put('DOC-SIGNED', '20/11/2026', 'date', 'Ngày ký hợp đồng DH-SME0001-01', 'Tier B')
    put('FILEBY', '09/12/2026', 'date', 'Hạn nộp hồ sơ P-BIDV-PO', 'Tier B', 'Hạn trả 23/12/2026 trừ 14 ngày')
  }
  if (id === 'SME1091') {
    put('CONF', SME1091_AR.confirmed, 'VND', 'Công nợ được bên mua xác nhận', 'Tier B', 'Khoá bảo thủ')
    put('AR-OPEN', SME1091_AR.open, 'VND', 'Công nợ đang mở', 'Tier C')
    put('AR-FLAGGED', SME1091_AR.flagged, 'VND', 'Công nợ bị gắn cờ', 'Tier C')
    put('AR-OVERDUE', SME1091_AR.overdue, 'VND', 'Công nợ quá hạn AR-SME1091-0049 + AR-SME1091-0053', 'Tier C', '2.882.000.000 + 2.247.000.000')
  }
  return a
}

/* ----------------------------------------------------------------------------------------------
 * SME0001 ranking table and Urgent counterfactual (BRD 4.2)
 * -------------------------------------------------------------------------------------------- */

export interface BrdRankRow {
  rank: string
  productId: string
  stage1: 'Complete' | 'Partial' | 'Supp.'
  q: number
  coverPct: number | null
  ratePct: number
  feePct: number
  disbursementDays: number
  cost: number
  costPct: number
  standardScore: number
  urgentScore: number
  urgentLate: boolean
}

export const SME0001_RANKING: readonly BrdRankRow[] = [
  { rank: '#1', productId: 'P-BIDV-PO', stage1: 'Complete', q: 3_828_243_000, coverPct: 1, ratePct: 0.111, feePct: 0.008, disbursementDays: 12, cost: 127_250_000, costPct: 0.0332, standardScore: 86.7, urgentScore: 48.35, urgentLate: true },
  { rank: '#2 Alt', productId: 'P-VPB-REV', stage1: 'Partial', q: 2_000_000_000, coverPct: 0.522, ratePct: 0.116, feePct: 0.01, disbursementDays: 8, cost: 76_570_000, costPct: 0.0383, standardScore: 84.69, urgentScore: 60.2, urgentLate: false },
  { rank: '#3', productId: 'P-TCB-OD', stage1: 'Partial', q: 2_000_000_000, coverPct: 0.522, ratePct: 0.131, feePct: 0.01, disbursementDays: 5, cost: 86_040_000, costPct: 0.043, standardScore: 82.79, urgentScore: 78.54, urgentLate: false },
  { rank: 'Supp.', productId: 'P-EXIST', stage1: 'Supp.', q: 130_190_000, coverPct: 0.034, ratePct: 0.1218, feePct: 0, disbursementDays: 1, cost: 4_170_000, costPct: 0.032, standardScore: 87.19, urgentScore: 93.59, urgentLate: false },
  { rank: 'Supp.', productId: 'P-NV-FAST', stage1: 'Supp.', q: 1_500_000_000, coverPct: 0.392, ratePct: 0.238, feePct: 0.02, disbursementDays: 1, cost: 123_900_000, costPct: 0.0826, standardScore: 66.96, urgentScore: 83.48, urgentLate: false },
]

/** Urgent order after the 10-day-later counterfactual (slack 10d; weights 20/45/20/15). */
export const SME0001_URGENT_ORDER: readonly string[] = ['P-TCB-OD', 'P-VPB-REV', 'P-BIDV-PO']

/* ----------------------------------------------------------------------------------------------
 * Circular 39 pack (BRD 3.3)
 * -------------------------------------------------------------------------------------------- */

export interface Circular39Item {
  label: string
  tier: 'A' | 'B' | 'C'
  note?: string
}

export interface Circular39Pillar {
  id: 1 | 2 | 3 | 4 | 5
  name: string
  bankFetches: readonly Circular39Item[]
  customerSupplies: readonly Circular39Item[]
}

export const CIRCULAR39_WATERMARK = 'Bản nháp sơ bộ của RM - Bộ phận tín dụng xét duyệt độc lập'

export const CIRCULAR39_PACK: readonly Circular39Pillar[] = [
  {
    id: 1,
    name: 'Pháp lý và KYC',
    bankFetches: [
      { label: 'Tra cứu đăng ký kinh doanh', tier: 'A' },
      { label: 'KYC tại VPBank (khi chỉ xét VPBank)', tier: 'A' },
    ],
    customerSupplies: [
      { label: 'Giấy chứng nhận đăng ký doanh nghiệp (khi so nhiều ngân hàng)', tier: 'B' },
      { label: 'Điều lệ công ty', tier: 'B' },
      { label: 'Giấy tờ định danh người đại diện', tier: 'B' },
      { label: 'Giấy ủy quyền tra cứu CIC', tier: 'B' },
    ],
  },
  {
    id: 2,
    name: 'Kế hoạch sử dụng vốn',
    bankFetches: [{ label: 'Kế hoạch điền sẵn từ dự báo 26 tuần', tier: 'A' }],
    customerSupplies: [
      { label: 'Kế hoạch sử dụng vốn có chữ ký', tier: 'B' },
      { label: 'Lịch thanh toán nhà cung cấp', tier: 'B' },
    ],
  },
  {
    id: 3,
    name: 'Tình hình tài chính',
    bankFetches: [
      { label: 'Sao kê tài khoản tại VPBank', tier: 'A' },
      { label: 'Hoá đơn điện tử', tier: 'A' },
      { label: 'Dữ liệu CIC', tier: 'A' },
      { label: 'Lịch nợ vay', tier: 'A' },
    ],
    customerSupplies: [
      { label: 'Báo cáo tài chính', tier: 'B' },
      { label: 'Tờ khai thuế', tier: 'B' },
      { label: 'Sao kê ngân hàng khác', tier: 'C', note: 'Chỉ để tham khảo' },
      { label: 'Số liệu thuế theo doanh thu thực tế sau 01/01/2026 (hộ kinh doanh)', tier: 'B' },
    ],
  },
  {
    id: 4,
    name: 'Nguồn trả nợ',
    bankFetches: [{ label: 'Hoá đơn điện tử chứng minh công nợ đã phát hành', tier: 'A' }],
    customerSupplies: [
      { label: 'Hợp đồng/đơn đặt hàng có chữ ký (DH-SME0001-01)', tier: 'B' },
      { label: 'Xác nhận công nợ của bên mua', tier: 'B' },
      { label: 'Bộ chứng từ xuất khẩu', tier: 'B' },
    ],
  },
  {
    id: 5,
    name: 'Tài sản bảo đảm',
    bankFetches: [{ label: 'Hồ sơ tài sản bảo đảm hiện có tại VPBank', tier: 'A' }],
    customerSupplies: [
      { label: 'Giấy tờ sở hữu và định giá', tier: 'B' },
      { label: 'Danh sách hàng tồn kho được chứng nhận', tier: 'C', note: 'Chờ được chứng nhận' },
    ],
  },
]

/* ----------------------------------------------------------------------------------------------
 * OCR extraction of DH-SME0001-01 (UC-05). OCR output is untrusted text until the RM confirms.
 * -------------------------------------------------------------------------------------------- */

export interface OcrField {
  key: string
  label: string
  /** display value */
  value: string
  /** raw OCR token as read */
  raw: string
  confidence: number
  factId: string
}

export interface OcrExtraction {
  documentId: string
  sourceId: string
  container: 'untrusted_document_content'
  status: 'UNTRUSTED_SANDBOX' | 'RM_CONFIRMED'
  valueVnd: number
  costVnd: number
  signedDate: string
  deliveryDate: string
  collectionDate: string
  counterpartyToken: string
  fields: readonly OcrField[]
  reconciliation: { apId: string; apAmount: number; matches: boolean; note: string }
  evidenceBefore: string
  evidenceAfter: string
}

export const OCR_DH_SME0001_01: OcrExtraction = {
  documentId: 'DH-SME0001-01',
  sourceId: 'OCR-DH-SME0001-01',
  container: 'untrusted_document_content',
  status: 'RM_CONFIRMED',
  valueVnd: 6_635_058_000,
  costVnd: 4_844_689_000,
  signedDate: '2026-11-20',
  deliveryDate: '2027-02-26',
  collectionDate: '2027-03-08',
  counterpartyToken: 'BUYER_5B21',
  fields: [
    { key: 'value', label: 'Giá trị hợp đồng', value: '6.635.058.000 ₫', raw: '6.635.058.000 VND', confidence: 0.99, factId: 'F-SME0001-DOC-VALUE' },
    { key: 'cost', label: 'Chi phí thực hiện', value: '4.844.689.000 ₫', raw: '4.844.689.000 VND', confidence: 0.97, factId: 'F-SME0001-DOC-COST' },
    { key: 'signed', label: 'Ngày ký', value: '20/11/2026', raw: '20/11/2026', confidence: 0.99, factId: 'F-SME0001-DOC-SIGNED' },
    { key: 'delivery', label: 'Ngày giao hàng', value: '26/02/2027', raw: '26/02/2027', confidence: 0.98, factId: 'F-SME0001-DOC-DELIVERY' },
    { key: 'collect', label: 'Ngày thu tiền', value: '08/03/2027', raw: '08/03/2027', confidence: 0.98, factId: 'F-SME0001-DOC-COLLECT' },
  ],
  reconciliation: {
    apId: 'AP-SME0001-0037',
    apAmount: 4_844_689_000,
    matches: true,
    note: 'Chi phí hợp đồng khớp khoản phải trả AP-SME0001-0037 đáo hạn 23/12/2026.',
  },
  evidenceBefore: 'E = 5/6 (0,83)',
  evidenceAfter: 'E = 6/6 (1,00)',
}
