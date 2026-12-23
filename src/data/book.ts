import { DEMO_CASE_IDS } from './cases'
import type { Sme } from './types'

/**
 * The client book of the signed-in RM.
 *
 * A branch SME RM looks after a few dozen clients, not the whole 1,350-profile snapshot.
 * The 06:00 scan covers the bank's VPBank-scope clients plus this book (see scan-scope.ts); what one RM sees by
 * default is their own book: the four demo cases plus a fixed, seeded slice of the rest.
 * The slice is deterministic so screenshots, tests and demos always show the same clients.
 */
export const BOOK_SIZE = 32

function seededRank(id: string): number {
  // FNV-1a: stable across runs and browsers
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

const cache = new WeakMap<readonly Sme[], ReadonlySet<string>>()

export function rmBookIds(smes: readonly Sme[]): ReadonlySet<string> {
  const hit = cache.get(smes)
  if (hit) return hit
  const demo = new Set<string>(DEMO_CASE_IDS)
  const rest = smes
    .filter((s) => !demo.has(s.id) && s.hkd === 0)
    .map((s) => ({ id: s.id, rank: seededRank(s.id) }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, BOOK_SIZE - demo.size - 2)
    .map((s) => s.id)
  // two household businesses so the HKD flow is part of the book, as in the BRD
  const hkd = smes
    .filter((s) => s.hkd === 1)
    .map((s) => ({ id: s.id, rank: seededRank(s.id) }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 2)
    .map((s) => s.id)
  const ids = new Set<string>([...demo, ...rest, ...hkd])
  cache.set(smes, ids)
  restCache.set(smes, rest)
  return ids
}

const restCache = new WeakMap<readonly Sme[], readonly string[]>()

/** How many of the 32 clients have already switched on 3-scope sharing; the rest are the RM's invitations to send. */
export const BOOK_CONSENTED = 28

export interface BookConsentPlan {
  /** sharing already on (seeded, as if granted at onboarding) */
  granted: readonly string[]
  /** never switched on: the RM still needs to invite them */
  notYet: readonly string[]
  /** switched on before, then off: shows the revoked path */
  revoked: readonly string[]
}

/**
 * Deterministic split of the book: the demo cases keep their own seed, the last-ranked SME clients
 * are left without consent (one of them revoked), everyone else has sharing on.
 */
export function bookConsentPlan(smes: readonly Sme[]): BookConsentPlan {
  const ids = rmBookIds(smes)
  const rest = restCache.get(smes) ?? []
  const missing = ids.size - BOOK_CONSENTED
  const without = rest.slice(rest.length - missing)
  const demo = new Set<string>(DEMO_CASE_IDS)
  const off = new Set(without)
  return {
    granted: [...ids].filter((id) => !demo.has(id) && !off.has(id)),
    notYet: without.slice(1),
    revoked: without.slice(0, 1),
  }
}

export function inBook(smes: readonly Sme[], id: string): boolean {
  return rmBookIds(smes).has(id)
}
