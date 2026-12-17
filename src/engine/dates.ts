import type { IsoDate } from '../data/types'

/** Snapshot date (BRD A01): W1 = 2026-12-03 .. 2026-12-09. */
export const ASOF: IsoDate = '2026-12-03'
export const DAY_MS = 86_400_000

/** UTC midnight in ms; avoids time-zone drift. */
export function parseIso(d: IsoDate): number {
  const [y, m, day] = d.split('-').map(Number)
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, day ?? 1)
}

export function toIso(ms: number): IsoDate {
  const d = new Date(ms)
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(d.getUTCDate()).padStart(2, '0')
  return `${d.getUTCFullYear()}-${mm}-${dd}`
}

export function addDays(d: IsoDate, n: number): IsoDate {
  return toIso(parseIso(d) + n * DAY_MS)
}

/** Whole days from `a` to `b` (b - a). */
export function dayDiff(a: IsoDate, b: IsoDate): number {
  return Math.round((parseIso(b) - parseIso(a)) / DAY_MS)
}

/** Days from the snapshot date. */
export function daysFromAsof(d: IsoDate, asof: IsoDate = ASOF): number {
  return dayDiff(asof, d)
}

/** First day of forecast week k (1-based). */
export function weekStart(k: number, asof: IsoDate = ASOF): IsoDate {
  return addDays(asof, (k - 1) * 7)
}

export function weekEnd(k: number, asof: IsoDate = ASOF): IsoDate {
  return addDays(asof, (k - 1) * 7 + 6)
}

/** `dd/mm/yyyy` */
export function fmtDate(d: IsoDate): string {
  const [y, m, day] = d.split('-')
  return `${day}/${m}/${y}`
}

/** e.g. `03/12–09/12` or with year when the week ends in 2027. */
export function weekLabel(k: number, asof: IsoDate = ASOF): string {
  const a = weekStart(k, asof)
  const b = weekEnd(k, asof)
  const short = (d: IsoDate) => `${d.slice(8, 10)}/${d.slice(5, 7)}`
  return `${short(a)}–${short(b)}${b.startsWith('2026') ? '' : `/${b.slice(0, 4)}`}`
}
