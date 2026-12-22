import type { Sme } from '../data/types'
import { ASOF, daysFromAsof } from './dates'
import type { Forecast, P08Result, PriorityCode, Triage, TriggerCode } from './types'

const LABELS: Readonly<Record<TriggerCode, string>> = {
  T01: 'Thiếu hụt thực tế (Factual Gap)',
  T02: 'Vi phạm mức an toàn (Buffer Breach)',
  T03: 'Công nợ phải thu/phải trả đến hạn trong 14 ngày',
  T04: 'Bằng chứng mới làm bản nháp cũ mất hiệu lực',
  T05: 'P08 hoặc doanh thu giảm từ 20% so với tháng trước',
  T06: 'Xung đột dữ liệu công nợ',
  T07: 'Khách hàng chủ động yêu cầu',
  T08: 'Khách hàng khách ngừng chia sẻ (consent)',
}

function mean(a: readonly number[], from: number, to: number): number {
  let s = 0
  for (let i = from; i < to; i++) s += a[i] ?? 0
  return s / (to - from)
}

/**
 * Triage T01-T08 and priority P1-P3 (BR-TRIG-01).
 * P1: critical AP <= 7 days or negative balance in W1. P2: negative in W1-13. P3: negative in W14-26, T02, conflicts.
 * CIC 3-5 or overdue: NON_CREDIT_ONLY / LOW_PRIORITY (P3) and never purged.
 * `events` carries event-driven triggers (T04, T07, T08) raised outside the daily batch.
 */
export function triage(sme: Sme, f: Forecast, p08: P08Result, events: readonly TriggerCode[] = []): Triage {
  const triggers: { code: TriggerCode; label: string; detail: string }[] = []
  const add = (code: TriggerCode, detail: string) => triggers.push({ code, label: LABELS[code], detail })

  if (f.F > 0) add('T01', `Số dư âm từ tuần ${f.firstNegWeek ?? f.minWeek}, đáy ở tuần ${f.minWeek}`)
  else if (f.N > 0) add('T02', 'Không âm nhưng thấp hơn mức an toàn')

  const dueSoon = [sme.cf, sme.ex, sme.uc.top].some((x) => x !== null && daysFromAsof(x.d) >= 0 && daysFromAsof(x.d) <= 14)
  if ((f.slackDays !== null && f.slackDays <= 14) || dueSoon)
    add('T03', f.slackDays !== null && f.slackDays <= 14 ? `Khoản phải trả quan trọng còn ${f.slackDays} ngày` : 'Khoản phải thu đến hạn trong 14 ngày')

  const early = mean(sme.in26, 0, 4)
  const later = mean(sme.in26, 4, 8)
  const drop = early > 0 ? later / early - 1 : 0
  if (p08.triggered) add('T05', 'Khoá P08 (lỗ vận hành và N lớn hơn chi phí một tháng)')
  else if (drop <= -0.2) add('T05', `Dòng tiền vào tuần 5-8 giảm ${Math.round(-drop * 100)}% so với tuần 1-4`)

  if ((sme.conf > 0 && sme.od.n > 0) || (sme.conf === 0 && sme.uc.a > 0 && sme.col === 'hang_ton'))
    add('T06', 'Công nợ được xác nhận khác công nợ đang mở hoặc quá hạn; khoá theo số bảo thủ')

  for (const e of events) if (!triggers.some((t) => t.code === e)) add(e, 'Sự kiện được ghi nhận ngoài lượt quét 06:00')

  const nonCredit = sme.cic >= 3 || sme.odu === 1
  let priority: PriorityCode | null = null
  if (f.N > 0) {
    if ((f.slackDays !== null && f.slackDays <= 7) || f.firstNegWeek === 1) priority = 'P1'
    else if (f.firstNegWeek !== null && f.firstNegWeek <= 13) priority = 'P2'
    else priority = 'P3'
  }
  if (nonCredit) priority = 'P3'

  const primary = triggers[0]?.code ?? 'NONE'
  return {
    triggers,
    priority,
    route: nonCredit ? 'NON_CREDIT_ONLY' : 'ADVISORY',
    queue: nonCredit ? 'LOW_PRIORITY' : 'NORMAL',
    dedupeKey: `${sme.id}:${primary}:${ASOF}`,
  }
}
