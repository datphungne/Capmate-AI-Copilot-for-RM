import { create } from 'zustand'
import { type AuditDraft, type AuditEntry, appendEntry, seedAuditLog, verifyChain } from '../data/audit'
import { ASOF } from '../engine/dates'

/** Append-only WORM log store. There is deliberately no update or delete action (H6). */
interface AuditState {
  entries: readonly AuditEntry[]
  /** append an entry stamped now (ICT) */
  append: (draft: Omit<AuditDraft, 'ts' | 'snapshotVersion'> & { ts?: string }) => AuditEntry
  /** first broken seq, or null when the hash chain is intact */
  verify: () => number | null
}

let traceCounter = 9000

export function newTraceId(): string {
  traceCounter += 1
  return `tr-${traceCounter}`
}

/** ISO timestamp in +07:00 using the real clock (offset applied manually, no TZ dependency). */
function nowIct(): string {
  const ms = Date.now() + 7 * 3_600_000
  const iso = new Date(ms).toISOString().slice(0, 19)
  return `${iso}+07:00`
}

export const useAuditStore = create<AuditState>()((set, get) => ({
  entries: seedAuditLog(),
  append: (draft) => {
    const full: AuditDraft = { ...draft, ts: draft.ts ?? nowIct(), snapshotVersion: `snap-${ASOF}` }
    const next = appendEntry(get().entries, full)
    set({ entries: next })
    return next[next.length - 1] as AuditEntry
  },
  verify: () => verifyChain(get().entries),
}))
