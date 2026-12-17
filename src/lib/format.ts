const vnd = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })
const vnd1 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 })
const vnd2 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })

export type FormatVndOptions = {
  /** Shorten to nghìn / triệu / tỷ. */
  compact?: boolean
  /** Append the "₫" symbol (default true). */
  symbol?: boolean
}

/** 1250000 -> "1.250.000 ₫"; compact: "1,25 triệu ₫". */
export function formatVnd(n: number, { compact = false, symbol = true }: FormatVndOptions = {}): string {
  if (!Number.isFinite(n)) return '—'
  const suffix = symbol ? '\u00a0₫' : ''
  if (!compact) return `${vnd.format(Math.round(n))}${suffix}`
  const abs = Math.abs(n)
  if (abs >= 1e9) return `${vnd2.format(n / 1e9)} tỷ${suffix}`
  if (abs >= 1e6) return `${vnd2.format(n / 1e6)} triệu${suffix}`
  if (abs >= 1e3) return `${vnd1.format(n / 1e3)} nghìn${suffix}`
  return `${vnd.format(Math.round(n))}${suffix}`
}

/** 4_200_000_000 -> "4,2 tỷ". */
export function formatBillion(n: number, digits = 1): string {
  if (!Number.isFinite(n)) return '—'
  const f = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 0, maximumFractionDigits: digits })
  return `${f.format(n / 1e9)} tỷ`
}

/** Date | ISO string -> "dd/MM/yyyy" (UTC+7 calendar day). */
export function formatDate(input: Date | string | number): string {
  const d = input instanceof Date ? input : new Date(input)
  if (Number.isNaN(d.getTime())) return '—'
  const parts = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' }).formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return `${get('day')}/${get('month')}/${get('year')}`
}

/** Ratio (0.1234) -> "12,3%". Pass `isPercent` when the input is already 12.34. */
export function formatPct(value: number, digits = 1, isPercent = false): string {
  if (!Number.isFinite(value)) return '—'
  const f = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 0, maximumFractionDigits: digits })
  return `${f.format(isPercent ? value : value * 100)}%`
}
