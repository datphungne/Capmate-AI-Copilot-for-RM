import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { type AuditDraft, type AuditEntry, appendEntry, seedAuditLog, verifyChain } from '../data/audit'
import { ASOF } from '../engine/dates'
import { jsonStorage, storageKey } from '../lib/persist'

/** Append-only log store. There is deliberately no update or delete action. */
interface AuditState {
  entries: readonly AuditEntry[]
  /** append an entry stamped now (ICT) */
  append: (draft: Omit<AuditDraft, 'ts' | 'snapshotVersion'> & { ts?: string }) => AuditEntry
  /** first broken seq, or null when the hash chain is intact */
  verify: () => number | null
}

let traceCounter = 9000

/** Next trace id. Continues after the highest id already in the (persisted) log so reloads never reuse one. */
export function newTraceId(): string {
  for (const e of useAuditStore.getState().entries) {
    const n = Number(e.traceId.replace(/^tr-/, ''))
    if (Number.isFinite(n) && n > traceCounter) traceCounter = n
  }
  traceCounter += 1
  return `tr-${traceCounter}`
}

/** ISO timestamp in +07:00 using the real clock (offset applied manually, no TZ dependency). */
function nowIct(): string {
  const ms = Date.now() + 7 * 3_600_000
  const iso = new Date(ms).toISOString().slice(0, 19)
  return `${iso}+07:00`
}

export const useAuditStore = create<AuditState>()(
  persist(
    (set, get) => ({
      entries: seedAuditLog(),
      append: (draft) => {
        const full: AuditDraft = { ...draft, ts: draft.ts ?? nowIct(), snapshotVersion: `snap-${ASOF}` }
        const next = appendEntry(get().entries, full)
        set({ entries: next })
        return next[next.length - 1] as AuditEntry
      },
      verify: () => verifyChain(get().entries),
    }),
    {
      name: storageKey('audit'),
      version: 1,
      storage: jsonStorage(),
      partialize: (s) => ({ entries: s.entries }),
    },
  ),
)

export function resetAuditStore(): void {
  traceCounter = 9000
  useAuditStore.setState({ entries: seedAuditLog() })
}
