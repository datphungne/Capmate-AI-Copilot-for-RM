import type { Forecast, Sizing } from './types'

const DAYS_PER_MONTH = 30

export interface LoanTerm {
  /** Short label, e.g. "3 tháng"; null when no term can be suggested yet. */
  label: string | null
  text: string
}

/**
 * Suggested loan term: from disbursement to the day the money comes back, rounded up to whole months
 * and never above the product maximum. Display only: cost still uses the exact number of days.
 */
export function loanTerm(sizing: Pick<Sizing, 'useDays' | 'tenorDays' | 'datedRepayment'>, forecast: Pick<Forecast, 'recoveryWeek'>): LoanTerm {
  const { useDays, tenorDays, datedRepayment } = sizing
  if (!datedRepayment && forecast.recoveryWeek === null) return { label: null, text: 'Chưa rõ ngày có tiền để trả, nên chưa chốt được kỳ hạn.' }
  if (useDays > tenorDays) return { label: null, text: `Cần tiền khoảng ${useDays} ngày, dài hơn mức tối đa ${tenorDays} ngày của gói này.` }
  const months = Math.ceil(useDays / DAYS_PER_MONTH)
  const label = months * DAYS_PER_MONTH <= tenorDays ? `${months} tháng` : `${tenorDays} ngày`
  return { label, text: `Nên vay khoảng ${label}: cần tiền ${useDays} ngày, gói này cho vay tối đa ${tenorDays} ngày.` }
}
