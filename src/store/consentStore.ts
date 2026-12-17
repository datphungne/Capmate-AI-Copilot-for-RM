import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { businessToken } from '../data/cases'
import { jsonStorage, storageKey } from '../lib/persist'
import { newTraceId, useAuditStore } from './auditStore'

/** The three consent scopes of H1. */
export type ConsentScope = 'bank_statements' | 'e_invoices' | 'cic'
export const CONSENT_SCOPES: readonly ConsentScope[] = ['bank_statements', 'e_invoices', 'cic']

export const SCOPE_LABELS: Readonly<Record<ConsentScope, string>> = {
  bank_statements: 'Sao kê tài khoản',
  e_invoices: 'Hoá đơn điện tử',
  cic: 'Dữ liệu CIC',
}

export type ScopeStatus = 'NONE' | 'ACTIVE' | 'REVOKED'

export interface ConsentRecord {
  caseId: string
  scopes: Readonly<Record<ConsentScope, ScopeStatus>>
  /** increments on every grant or revoke; drafts bind to the version they were built under */
  version: number
  updatedAt: string
}

export function emptyConsent(caseId: string): ConsentRecord {
  return { caseId, scopes: { bank_statements: 'NONE', e_invoices: 'NONE', cic: 'NONE' }, version: 0, updatedAt: '' }
}

/** Queries are allowed only when all three scopes are ACTIVE (H1: zero queries before consent). */
export function isConsentActive(r: ConsentRecord | undefined): boolean {
  return !!r && CONSENT_SCOPES.every((s) => r.scopes[s] === 'ACTIVE')
}

export function isConsentRevoked(r: ConsentRecord | undefined): boolean {
  return !!r && CONSENT_SCOPES.some((s) => r.scopes[s] === 'REVOKED')
}

function active(caseId: string, version: number, at: string): ConsentRecord {
  return {
    caseId,
    scopes: { bank_statements: 'ACTIVE', e_invoices: 'ACTIVE', cic: 'ACTIVE' },
    version,
    updatedAt: at,
  }
}

const SEED_AT = '2026-12-03T08:00:00+07:00'
/** Demo cases start with consent granted (assumption A02: 3-scope consent granted in the sandbox UI). */
const SEED: Record<string, ConsentRecord> = {
  SME0009: active('SME0009', 1, SEED_AT),
  SME1091: active('SME1091', 1, SEED_AT),
  SME0007: active('SME0007', 1, SEED_AT),
  SME0001: active('SME0001', 1, SEED_AT),
  SME0412: {
    caseId: 'SME0412',
    scopes: { bank_statements: 'ACTIVE', e_invoices: 'ACTIVE', cic: 'REVOKED' },
    version: 2,
    updatedAt: '2026-12-03T11:02:14+07:00',
  },
}

interface RevocationEvent {
  caseId: string
  scope: ConsentScope
  at: string
  seq: number
}

interface ConsentState {
  byCase: Readonly<Record<string, ConsentRecord>>
  /** monotonically growing; the case store reacts to new entries (fail-closed) */
  revocations: readonly RevocationEvent[]
  get: (caseId: string) => ConsentRecord
  /** grant every scope in `scopes` (default all three) */
  grant: (caseId: string, scopes?: readonly ConsentScope[]) => void
  /** revoke one scope or all of them; halts immediately */
  revoke: (caseId: string, scope?: ConsentScope) => void
  /** gate used by every data query (H1) */
  canQuery: (caseId: string) => boolean
  /** seed the RM book's baseline consent; never overwrites a record that already exists */
  seedBook: (granted: readonly string[], revoked: readonly string[]) => void
}

function nowIct(): string {
  return `${new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 19)}+07:00`
}

export const useConsentStore = create<ConsentState>()(
  persist(
    (set, getState) => ({
  byCase: SEED,
  revocations: [],
  get: (caseId) => getState().byCase[caseId] ?? emptyConsent(caseId),
  grant: (caseId, scopes = CONSENT_SCOPES) => {
    const cur = getState().get(caseId)
    const at = nowIct()
    const next: Record<ConsentScope, ScopeStatus> = { ...cur.scopes }
    for (const s of scopes) next[s] = 'ACTIVE'
    const rec: ConsentRecord = { caseId, scopes: next, version: cur.version + 1, updatedAt: at }
    set({ byCase: { ...getState().byCase, [caseId]: rec } })
    useAuditStore.getState().append({
      ts: at,
      actor: `customer:${businessToken(caseId)}`,
      actorKind: 'customer',
      action: 'CONSENT_GRANTED',
      caseId,
      businessToken: businessToken(caseId),
      detail: `Đồng ý phạm vi: ${scopes.join(', ')} (consent-v${rec.version})`,
      traceId: newTraceId(),
      consentVersion: `consent-v${rec.version}`,
    })
  },
  revoke: (caseId, scope) => {
    const cur = getState().get(caseId)
    const targets = scope ? [scope] : CONSENT_SCOPES
    const at = nowIct()
    const next: Record<ConsentScope, ScopeStatus> = { ...cur.scopes }
    for (const s of targets) next[s] = 'REVOKED'
    const rec: ConsentRecord = { caseId, scopes: next, version: cur.version + 1, updatedAt: at }
    const seq = getState().revocations.length + 1
    set({
      byCase: { ...getState().byCase, [caseId]: rec },
      revocations: [...getState().revocations, ...targets.map((s) => ({ caseId, scope: s, at, seq }))],
    })
    useAuditStore.getState().append({
      ts: at,
      actor: `customer:${businessToken(caseId)}`,
      actorKind: 'customer',
      action: 'CONSENT_REVOKED',
      caseId,
      businessToken: businessToken(caseId),
      detail: `Thu hồi đồng ý phạm vi ${targets.join(', ')}; dừng ngay công cụ đang chạy và vô hiệu hoá bản nháp chưa phát hành`,
      traceId: newTraceId(),
      consentVersion: `consent-v${rec.version}`,
    })
  },
  canQuery: (caseId) => isConsentActive(getState().byCase[caseId]),
  seedBook: (granted, revoked) => {
    const cur = getState().byCase
    const add: Record<string, ConsentRecord> = {}
    for (const id of granted) if (!cur[id]) add[id] = active(id, 1, SEED_AT)
    for (const id of revoked)
      if (!cur[id]) add[id] = { caseId: id, scopes: { bank_statements: 'REVOKED', e_invoices: 'REVOKED', cic: 'REVOKED' }, version: 2, updatedAt: '2026-12-02T16:40:00+07:00' }
    if (Object.keys(add).length > 0) set({ byCase: { ...cur, ...add } })
  },
    }),
    {
      name: storageKey('consent'),
      version: 1,
      storage: jsonStorage(),
      partialize: (s) => ({ byCase: s.byCase, revocations: s.revocations }),
    },
  ),
)

export function resetConsentStore(): void {
  useConsentStore.setState({ byCase: SEED, revocations: [] })
}
