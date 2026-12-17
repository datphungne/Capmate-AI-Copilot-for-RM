/**
 * Unit conventions.
 *
 * The snapshot (public/data/portfolio.json) stores SME money in THOUSAND VND (nghin dong).
 * The product catalogue and the BRD golden values are in VND.
 * The engine converts SME fields ONCE, via `toVnd`, when it builds its working copy, and every engine
 * output (Fact.value, forecast arrays, costs, caps) is in plain VND. Never mix the two units downstream.
 */
export const THOUSAND = 1000

/** thousand VND -> VND */
export function toVnd(thousandVnd: number): number {
  return thousandVnd * THOUSAND
}

/** Round to the nearest 1,000 VND (BR-PARAM P02). */
export function roundThousand(vnd: number): number {
  return Math.round(vnd / THOUSAND) * THOUSAND
}

/** Ceil to 1,000,000 VND for UI display only (BR-PARAM P04); exact VND stays in the Fact Store. */
export function ceilMillion(vnd: number): number {
  return Math.ceil(vnd / 1_000_000) * 1_000_000
}

export function clip(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x))
}

/** Safe indexed read for noUncheckedIndexedAccess. */
export function at(arr: readonly number[], i: number): number {
  return arr[i] ?? 0
}
