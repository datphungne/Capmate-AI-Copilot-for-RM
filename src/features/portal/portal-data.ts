import { CASES, DEMO_CASE_IDS, businessToken } from '@/data/cases'
import type { DemoCaseId } from '@/data/cases'
import type { Portfolio, Sme } from '@/data/types'
import type { Fact, FactSource, FactUnit } from '@/engine/types'

export type PortalKind = 'demo' | 'hkd'

export interface PortalProfile {
  id: string
  /** PII-safe token; the only identifier ever rendered */
  token: string
  kind: PortalKind
  caption: string
  sme: Sme
}

/** First household-business profile with at least 2 missing documents (Doc-Constrained), else the first HKD. */
export function pickHkd(portfolio: Portfolio): Sme | undefined {
  const all = portfolio.smes.filter((s) => s.hkd === 1)
  return all.find((s) => s.docs.filter((d) => d[1] === 0).length >= 2) ?? all[0]
}

function shortCaption(id: DemoCaseId): string {
  const segment = CASES[id].segment
  return segment.length > 38 ? `${segment.slice(0, 36)}…` : segment
}

export function buildProfiles(portfolio: Portfolio): readonly PortalProfile[] {
  const out: PortalProfile[] = []
  for (const id of DEMO_CASE_IDS) {
    const sme = portfolio.smes.find((s) => s.id === id)
    if (sme) out.push({ id, token: businessToken(id), kind: 'demo', caption: shortCaption(id), sme })
  }
  const hkd = pickHkd(portfolio)
  if (hkd) out.push({ id: hkd.id, token: businessToken(hkd.id), kind: 'hkd', caption: 'Hộ kinh doanh (HKD)', sme: hkd })
  return out
}

/** Provenance fact built in the portal for values that do not come from the engine Fact Store. */
export function localFact(id: string, label: string, value: number | string, unit: FactUnit, source: FactSource, formula?: string): Fact {
  return formula === undefined ? { id, value, unit, label, source } : { id, value, unit, label, source, formula }
}

/** Add whole calendar months to an ISO date (UTC, day clamped to 28 to stay valid). */
export function addMonthsIso(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const base = Date.UTC(y ?? 1970, (m ?? 1) - 1 + months, Math.min(d ?? 1, 28))
  return new Date(base).toISOString().slice(0, 10)
}

export function formatIso(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d ?? ''}/${m ?? ''}/${y ?? ''}`
}

export function formatIctTimestamp(ts: string): string {
  const date = ts.slice(0, 10)
  const time = ts.slice(11, 16)
  return `${formatIso(date)} ${time}`
}

/** Single profile for a customer who may only see their own business. */
export function buildOwnProfile(portfolio: Portfolio, id: string): readonly PortalProfile[] {
  const sme = portfolio.smes.find((s) => s.id === id)
  if (!sme) return []
  return [{ id, token: businessToken(id), kind: sme.hkd === 1 ? 'hkd' : 'demo', caption: sme.hkd === 1 ? 'Hộ kinh doanh (HKD)' : sme.in, sme }]
}
