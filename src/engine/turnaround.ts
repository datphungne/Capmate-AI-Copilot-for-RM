import type { IsoDate, Sme } from '../data/types'
import { fmtDate, weekEnd, weekStart } from './dates'
import { factId, type FactStore } from './facts'
import { viDecimal, vndFull, vndShort } from './text'
import type { Forecast, P08Result } from './types'
import { toVnd } from './units'

/** Scenario size of the two profit levers, in ratio points of revenue. */
export const REPRICE_PP = 0.04
export const OVERHEAD_PP = 0.03

export interface LeverGap {
  /** loss still open after both levers, ratio of revenue */
  ratio: number
  /** same gap in VND per month */
  monthly: number
  factId: string
  text: string
}

export interface UrgentStep {
  text: string
  /** the amount inside `text` the fact belongs to; its citation goes right after it */
  figure: string | null
  factId: string | null
}

export interface TurnaroundPlan {
  /** null when the two levers are enough to break even */
  gap: LeverGap | null
  /** null when the balance never goes negative */
  urgent: { title: string; steps: readonly UrgentStep[]; note: UrgentStep } | null
}

interface TurnaroundInput {
  sme: Sme
  forecast: Forecast
  p08: P08Result
}

/** "24–30/12", or "29/12–04/01" across months. */
export function weekRange(week: number): string {
  const [, m1 = '', d1 = ''] = weekStart(week).split('-')
  const [, m2 = '', d2 = ''] = weekEnd(week).split('-')
  return m1 === m2 ? `${d1}–${d2}/${m2}` : `${d1}/${m1}–${d2}/${m2}`
}

function leverGap(sme: Sme): LeverGap | null {
  const ratio = sme.oxr - sme.gm - REPRICE_PP - OVERHEAD_PP
  if (ratio <= 0.0005) return null
  const monthly = Math.round((toVnd(sme.rev) / 12) * ratio)
  const unit = sme.ic === 'logistics' ? 'tuyến' : 'mảng'
  return {
    ratio,
    monthly,
    factId: factId(sme.id, 'LEVER', 'GAP'),
    text: `Làm cả hai việc đầu vẫn còn hụt ${viDecimal(ratio * 100, 1)} điểm phần trăm, khoảng ${Math.round(monthly / 1e6)} triệu mỗi tháng. Cần tăng thêm giá, cắt thêm chi phí hoặc dừng ${unit} đang lỗ mới hết lỗ.`,
  }
}

/** The largest supplier payment due in the first week the balance is negative. */
function deferrable(sme: Sme, week: number): { amount: number; due: IsoDate } | null {
  const due = sme.ap.filter((x) => x.d >= weekStart(week) && x.d <= weekEnd(week)).sort((a, b) => b.a - a.a)[0]
  return due ? { amount: toVnd(due.a), due: due.d } : null
}

/**
 * What a loss-making client (P08) is told besides the three levers: how much loss the levers leave open,
 * and what to do before the first negative week. Never suggests a loan. Null for every other case.
 */
export function turnaroundPlan({ sme, forecast: f, p08 }: TurnaroundInput): TurnaroundPlan | null {
  if (!p08.triggered) return null
  const week = f.firstNegWeek
  if (week === null) return { gap: leverGap(sme), urgent: null }
  const ap = deferrable(sme, week)
  const overdue = toVnd(sme.od.a)
  const shortfall = -(f.B[week] ?? 0)
  const amounts = [ap?.amount ?? 0, overdue].filter((x) => x > 0)
  const freed = amounts.reduce((s, x) => s + x, 0)
  const steps: UrgentStep[] = [
    ap
      ? { text: `Xin nhà cung cấp cho trả chậm khoản ${vndFull(ap.amount)} đến hạn ${fmtDate(ap.due)}.`, figure: vndFull(ap.amount), factId: factId(sme.id, 'URGENT', 'DEFER') }
      : { text: 'Xin nhà cung cấp cho trả chậm các khoản sắp đến hạn.', figure: null, factId: null },
    ...(overdue > 0 ? [{ text: `Thu khoản khách nợ quá hạn ${vndFull(overdue)}.`, figure: vndFull(overdue), factId: factId(sme.id, 'URGENT', 'COLLECT') }] : []),
    { text: 'Bàn với chủ doanh nghiệp về việc góp thêm vốn.', figure: null, factId: null },
  ]
  const cover =
    freed < shortfall
      ? `${amounts.length === 2 ? 'Hai khoản trên' : 'Các việc này'} chưa bù hết phần thiếu ${vndShort(shortfall)} của tuần ${weekRange(week)}.`
      : `Tuần ${weekRange(week)} thiếu ${vndShort(shortfall)}, và các tuần sau vẫn có thể thiếu tiếp.`
  return {
    gap: leverGap(sme),
    urgent: {
      title: `Việc cần làm ngay trước tuần ${weekRange(week)}`,
      steps,
      note: { text: `Trả chậm chỉ dời ngày trả, không làm giảm lỗ. ${cover}`, figure: vndShort(shortfall), factId: factId(sme.id, 'URGENT', 'SHORT') },
    },
  }
}

export function registerTurnaroundFacts(input: TurnaroundInput, store: FactStore): void {
  const plan = turnaroundPlan(input)
  if (!plan) return
  const { sme, forecast: f } = input
  const { gap } = plan
  if (gap)
    store.put(gap.factId, gap.monthly, 'VND', `Phần lỗ mỗi tháng còn lại sau hai việc tăng giá và cắt chi phí (${viDecimal(gap.ratio * 100, 2)} điểm phần trăm)`, 'Tier A', `(chi phí vận hành% - lãi gộp% - ${REPRICE_PP * 100}% - ${OVERHEAD_PP * 100}%) × doanh thu 12 tháng / 12`)
  const ap = f.firstNegWeek === null ? null : deferrable(sme, f.firstNegWeek)
  if (ap) store.put(factId(sme.id, 'URGENT', 'DEFER'), ap.amount, 'VND', `Khoản phải trả nhà cung cấp đến hạn ${fmtDate(ap.due)}`, 'Tier A', 'Khoản lớn nhất đến hạn trong tuần âm đầu tiên')
  if (f.firstNegWeek !== null) store.put(factId(sme.id, 'URGENT', 'SHORT'), -(f.B[f.firstNegWeek] ?? 0), 'VND', `Số tiền thiếu cuối tuần ${weekRange(f.firstNegWeek)}, tuần âm đầu tiên`, 'Tier A', `-B(${f.firstNegWeek})`)
  if (sme.od.a > 0) store.put(factId(sme.id, 'URGENT', 'COLLECT'), toVnd(sme.od.a), 'VND', 'Công nợ phải thu đã quá hạn', 'Tier A')
}

/** Plain-text version for drafts and chats. `cite` adds the fact ids the RM can open. */
export function turnaroundText(plan: TurnaroundPlan, cite: boolean): string {
  const withRef = ({ text, figure, factId: id }: UrgentStep) => (cite && figure && id ? text.replace(figure, `${figure} [${id}]`) : text)
  const blocks: string[] = []
  if (plan.gap) blocks.push(cite ? plan.gap.text.replace('mỗi tháng', `mỗi tháng [${plan.gap.factId}]`) : plan.gap.text)
  if (plan.urgent) {
    const steps = plan.urgent.steps.map((s, i) => `${i + 1}. ${withRef(s)}`)
    blocks.push(`${plan.urgent.title}:\n${steps.join('\n')}\n${withRef(plan.urgent.note)}`)
  }
  return blocks.join('\n\n')
}

export function turnaroundFactIds(plan: TurnaroundPlan): string[] {
  return [plan.gap?.factId, ...(plan.urgent?.steps.map((s) => s.factId) ?? []), plan.urgent?.note.factId].filter((x): x is string => typeof x === 'string')
}
