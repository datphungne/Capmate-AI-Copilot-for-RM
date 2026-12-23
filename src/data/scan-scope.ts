import { isConsentActive, type ConsentRecord } from '../store/consentStore'
import { rmBookIds } from './book'
import type { Portfolio, Sme } from './types'

type ConsentMap = Readonly<Record<string, ConsentRecord>>

/**
 * Who the 06:00 scan may look at. The bank only scans its own advisory clients (VPBank scope) plus the
 * market clients this RM has taken on; the rest of the simulated 1,350-profile dataset is never scanned.
 * H1: a client in the book without active consent is listed by name only and never analysed.
 */
export interface ScanScope {
  /** profiles the scan may analyse */
  allowed: readonly Sme[]
  /** clients in the RM's book who have not switched sharing on, or switched it off */
  waiting: readonly Sme[]
  book: ReadonlySet<string>
  vpbank: number
  market: number
}

let last: { portfolio: Portfolio; consents: ConsentMap; scope: ScanScope } | null = null

/**
 * Outside the book there is no consent record in the demo, so consent is assumed there (assumption A02);
 * an explicit record, for example a withdrawal, always wins.
 */
function mayAnalyse(id: string, inBook: boolean, consents: ConsentMap): boolean {
  const record = consents[id]
  return inBook || record ? isConsentActive(record) : true
}

/** Recomputed whenever a consent record changes; the same inputs return the same object. */
export function scanScope(portfolio: Portfolio, consents: ConsentMap): ScanScope {
  if (last && last.portfolio === portfolio && last.consents === consents) return last.scope
  const book = rmBookIds(portfolio.smes)
  const inScope = portfolio.smes.filter((s) => s.sc === 'v' || book.has(s.id))
  const vpbank = inScope.filter((s) => s.sc === 'v').length
  const scope: ScanScope = {
    allowed: inScope.filter((s) => mayAnalyse(s.id, book.has(s.id), consents)),
    waiting: inScope.filter((s) => book.has(s.id) && !mayAnalyse(s.id, true, consents)),
    book,
    vpbank,
    market: inScope.length - vpbank,
  }
  last = { portfolio, consents, scope }
  return scope
}
