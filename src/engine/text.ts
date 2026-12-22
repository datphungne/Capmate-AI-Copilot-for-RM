/** Vietnamese number / money formatting used inside engine texts (engine stays framework-free). */
const nf = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })
const nf0 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })

/** Full VND with grouping, e.g. `3.828.243.000 ₫`. */
export function vndFull(n: number): string {
  return `${nf0.format(Math.round(n))} ₫`
}

/** Short VND, e.g. `3,83 tỷ` or `130,19 triệu`. */
export function vndShort(n: number): string {
  const a = Math.abs(n)
  if (a >= 1e9) return `${nf.format(n / 1e9)} tỷ`
  if (a >= 1e6) return `${nf.format(n / 1e6)} triệu`
  return `${nf0.format(n)} ₫`
}

/** Vietnamese decimal, e.g. 86.7 -> "86,70". */
export function viDecimal(n: number, digits: number): string {
  return n.toFixed(digits).replace('.', ',')
}

export function pct(ratio: number, digits = 1): string {
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: digits }).format(ratio * 100)}%`
}
