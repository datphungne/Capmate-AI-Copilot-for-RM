import { create } from 'zustand'
import { businessToken } from '../data/cases'
import { containsBlockedPhrase, findBlockedPhrases, hasAdvisoryNotice } from '../engine/wording'
import { newTraceId, useAuditStore } from './auditStore'
import { useConsentStore } from './consentStore'

/** 7-state case lifecycle (BRD 7.2). */
export type CaseState =
  | 'DETECTED'
  | 'INVESTIGATING'
  | 'WAITING_FOR_CUSTOMER'
  | 'EVALUATING'
  | 'PENDING_RM_REVIEW'
  | 'APPROVED'
  | 'RELEASED'
  | 'RETURNED'
  | 'CLOSED'
  | 'REVOKED'

export const CASE_STATE_LABELS: Readonly<Record<CaseState, string>> = {
  DETECTED: 'Đã phát hiện',
  INVESTIGATING: 'Đang thu thập bằng chứng',
  WAITING_FOR_CUSTOMER: 'Chờ khách hàng trả lời',
  EVALUATING: 'Đang đánh giá',
  PENDING_RM_REVIEW: 'Chờ RM rà soát',
  APPROVED: 'RM đã ký duyệt nội dung',
  RELEASED: 'Đã gửi khách hàng',
  RETURNED: 'Trả lại để làm rõ',
  CLOSED: 'Đã đóng',
  REVOKED: 'Đã dừng do thu hồi đồng ý',
}

export const LIFECYCLE_ORDER: readonly CaseState[] = [
  'DETECTED',
  'INVESTIGATING',
  'WAITING_FOR_CUSTOMER',
  'EVALUATING',
  'PENDING_RM_REVIEW',
  'APPROVED',
  'RELEASED',
]

export interface RiskFlag {
  id: string
  label: string
  detail: string
}

/** Mandatory risk ticks before release (H3). */
export const RISK_FLAGS: readonly RiskFlag[] = [
  { id: 'RF-FACTS', label: 'Mọi con số có fact_id hợp lệ', detail: 'Đã đối chiếu số trong bản nháp với Fact Store (NFR-01).' },
  { id: 'RF-ELIG', label: 'Không vượt luật Appendix A / DO_NOT_BORROW', detail: 'Không có phương án bị chặn bởi A01–A10 hay P08 trong nội dung gửi khách.' },
  { id: 'RF-REPAY', label: 'Nguồn trả nợ có ngày cụ thể', detail: 'Nguồn trả nợ dẫn chiếu invoice_id / order_id có ngày thu (BR-CASH-02).' },
  { id: 'RF-SCOPE', label: 'Đúng phạm vi tư vấn', detail: 'Market scope không hiện sản phẩm chỉ dành cho VPBank và ngược lại (BR-SCOPE-01).' },
  { id: 'RF-PII', label: 'Không lộ thông tin cá nhân', detail: 'Tên, mã số thuế, số tài khoản, số điện thoại đã được che (NFR-02).' },
]

export interface CaseRecord {
  caseId: string
  state: CaseState
  ticks: Readonly<Record<string, boolean>>
  draftText: string | null
  /** true when an RM edit changed the AI draft */
  edited: boolean
  rationale: string
  draftValid: boolean
  history: readonly { state: CaseState; at: string; by: string }[]
}

export type ReleaseCheck =
  | { ok: true }
  | { ok: false; reasons: readonly string[] }

const RM_ACTOR = 'rm:RM_0412'

function nowIct(): string {
  return `${new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 19)}+07:00`
}

function fresh(caseId: string, state: CaseState = 'PENDING_RM_REVIEW'): CaseRecord {
  return {
    caseId,
    state,
    ticks: {},
    draftText: null,
    edited: false,
    rationale: '',
    draftValid: true,
    history: [{ state, at: '2026-12-03T06:00:00+07:00', by: 'system:scheduler-0600' }],
  }
}

const SEED: Record<string, CaseRecord> = {
  SME0001: fresh('SME0001', 'PENDING_RM_REVIEW'),
  SME0009: fresh('SME0009', 'WAITING_FOR_CUSTOMER'),
  SME1091: fresh('SME1091', 'EVALUATING'),
  SME0007: fresh('SME0007', 'PENDING_RM_REVIEW'),
}

interface CaseStoreState {
  byCase: Readonly<Record<string, CaseRecord>>
  get: (caseId: string) => CaseRecord
  setDraft: (caseId: string, text: string, byRm: boolean) => void
  toggleTick: (caseId: string, flagId: string) => void
  setRationale: (caseId: string, text: string) => void
  transition: (caseId: string, to: CaseState, by?: string) => void
  checkRelease: (caseId: string) => ReleaseCheck
  /** RM sign-off: PENDING_RM_REVIEW -> APPROVED -> RELEASED in one gated action */
  release: (caseId: string) => ReleaseCheck
  returnCase: (caseId: string, reason: string) => void
  invalidate: (caseId: string, reason: string) => void
}

export const useCaseStore = create<CaseStoreState>()((set, get) => {
  const put = (rec: CaseRecord) => set({ byCase: { ...get().byCase, [rec.caseId]: rec } })
  const log = (caseId: string, action: Parameters<ReturnType<typeof useAuditStore.getState>['append']>[0]['action'], detail: string, actor = RM_ACTOR) =>
    useAuditStore.getState().append({
      actor,
      actorKind: actor.startsWith('rm:') ? 'rm' : actor.startsWith('customer:') ? 'customer' : 'system',
      action,
      caseId,
      businessToken: businessToken(caseId),
      detail,
      traceId: newTraceId(),
      consentVersion: `consent-v${useConsentStore.getState().get(caseId).version}`,
    })

  return {
    byCase: SEED,
    get: (caseId) => get().byCase[caseId] ?? fresh(caseId, 'DETECTED'),
    setDraft: (caseId, text, byRm) => {
      const cur = get().get(caseId)
      put({ ...cur, draftText: text, edited: cur.edited || byRm, draftValid: true })
      if (byRm) log(caseId, 'RM_EDIT', `RM chỉnh sửa bản nháp (${text.length} ký tự); engine chạy lại để xác thực số liệu`)
    },
    toggleTick: (caseId, flagId) => {
      const cur = get().get(caseId)
      const next = !cur.ticks[flagId]
      put({ ...cur, ticks: { ...cur.ticks, [flagId]: next } })
      if (next) log(caseId, 'RISK_FLAG_TICKED', `Xác nhận cờ rủi ro ${flagId}`)
    },
    setRationale: (caseId, text) => put({ ...get().get(caseId), rationale: text }),
    transition: (caseId, to, by = RM_ACTOR) => {
      const cur = get().get(caseId)
      if (cur.state === to) return
      put({ ...cur, state: to, history: [...cur.history, { state: to, at: nowIct(), by }] })
      log(caseId, 'STATE_CHANGE', `${cur.state} → ${to}`, by)
    },
    checkRelease: (caseId) => {
      const cur = get().get(caseId)
      const reasons: string[] = []
      if (!useConsentStore.getState().canQuery(caseId)) reasons.push('Đồng ý 3 phạm vi chưa hiệu lực hoặc đã bị thu hồi (H1).')
      if (cur.state !== 'PENDING_RM_REVIEW') reasons.push(`Hồ sơ đang ở trạng thái ${CASE_STATE_LABELS[cur.state]}, chưa thể phát hành.`)
      const missing = RISK_FLAGS.filter((f) => !cur.ticks[f.id])
      if (missing.length > 0) reasons.push(`Còn ${missing.length} cờ rủi ro chưa xác nhận (H3).`)
      if (!cur.draftValid) reasons.push('Bản nháp đã bị vô hiệu do dữ liệu hoặc đồng ý thay đổi.')
      const text = cur.draftText ?? ''
      if (containsBlockedPhrase(text)) reasons.push(`Bản nháp chứa cụm từ bị chặn: ${findBlockedPhrases(text).join(', ')} (H4).`)
      if (text && !hasAdvisoryNotice(text)) reasons.push('Thiếu câu "Advisory output only - not a credit approval decision" (H4).')
      if (cur.edited && cur.rationale.trim().length < 10) reasons.push('RM đã sửa nội dung, cần ghi lý do tối thiểu 10 ký tự.')
      return reasons.length === 0 ? { ok: true } : { ok: false, reasons }
    },
    release: (caseId) => {
      const check = get().checkRelease(caseId)
      if (!check.ok) {
        const text = get().get(caseId).draftText ?? ''
        if (containsBlockedPhrase(text)) log(caseId, 'WORDING_BLOCKED', `Chặn phát hành: ${findBlockedPhrases(text).join(', ')}`)
        return check
      }
      get().transition(caseId, 'APPROVED')
      get().transition(caseId, 'RELEASED')
      log(caseId, 'RELEASED', 'Phát hành khuyến nghị tới Client Portal kèm thông báo tư vấn bắt buộc')
      return check
    },
    returnCase: (caseId, reason) => {
      get().transition(caseId, 'RETURNED')
      log(caseId, 'RETURNED', `Trả lại: ${reason}`)
    },
    invalidate: (caseId, reason) => {
      const cur = get().get(caseId)
      if (cur.state === 'RELEASED') return
      put({ ...cur, draftValid: false, state: 'REVOKED', history: [...cur.history, { state: 'REVOKED', at: nowIct(), by: 'system:guardrails' }] })
      log(caseId, 'DRAFT_INVALIDATED', reason, 'system:guardrails')
    },
  }
})

/* Fail-closed: any consent revocation instantly invalidates the unreleased draft (H1, T08). */
let seenRevocations = 0
useConsentStore.subscribe((s) => {
  const fresh = s.revocations.slice(seenRevocations)
  seenRevocations = s.revocations.length
  const ids = new Set(fresh.map((r) => r.caseId))
  for (const id of ids) useCaseStore.getState().invalidate(id, 'Consent_Revoked: dừng công cụ và vô hiệu bản nháp chưa phát hành')
})
