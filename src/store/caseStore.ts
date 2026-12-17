import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { businessToken } from '../data/cases'
import type { ScopeCode } from '../data/types'
import type { AuditAction } from '../data/audit'
import { jsonStorage, storageKey } from '../lib/persist'
import { containsBlockedPhrase, findBlockedPhrases, hasAdvisoryNotice } from '../engine/wording'
import { newTraceId, useAuditStore } from './auditStore'
import { useAuthStore } from './authStore'
import { useNotificationStore } from './notificationStore'
import { useConsentStore } from './consentStore'

/** Case lifecycle states. */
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

/** Mandatory risk ticks before release. */
export const RISK_FLAGS: readonly RiskFlag[] = [
  { id: 'RF-FACTS', label: 'Mọi con số có fact_id hợp lệ', detail: 'Đã đối chiếu số trong bản nháp với kho dữ kiện của hồ sơ.' },
  { id: 'RF-ELIG', label: 'Không vượt quy tắc điều kiện vay và cảnh báo không nên vay', detail: 'Không có phương án bị chặn bởi quy tắc A01–A10 hay khoá P08 trong nội dung gửi khách.' },
  { id: 'RF-REPAY', label: 'Nguồn trả nợ có ngày cụ thể', detail: 'Nguồn trả nợ dẫn chiếu invoice_id / order_id có ngày thu.' },
  { id: 'RF-SCOPE', label: 'Đúng phạm vi tư vấn', detail: 'Market scope không hiện sản phẩm chỉ dành cho VPBank và ngược lại.' },
  { id: 'RF-PII', label: 'Không lộ thông tin cá nhân', detail: 'Tên, mã số thuế, số tài khoản, số điện thoại đã được che.' },
]

export interface CaseNote {
  id: string
  text: string
  by: string
  at: string
}

export interface CaseRecord {
  caseId: string
  state: CaseState
  ticks: Readonly<Record<string, boolean>>
  draftText: string | null
  /** true when an RM edit changed the AI draft */
  edited: boolean
  rationale: string
  draftValid: boolean
  /** RM display name the case is assigned to */
  assignee: string | null
  notes: readonly CaseNote[]
  history: readonly { state: CaseState; at: string; by: string }[]
}

export type IntakeSegment = 'sme' | 'hkd'

/** Fields entered when an RM opens a case manually. */
export interface IntakePayload {
  /** masked business token, e.g. BIZ_7F3A */
  businessToken: string
  scope: ScopeCode
  segment: IntakeSegment
  industry: string
  /** estimated financing need, VND */
  needEstimateVnd: number
  /** ISO date YYYY-MM-DD */
  dueDate: string
  note: string
}

export interface IntakeCase extends IntakePayload {
  caseId: string
  createdAt: string
  createdBy: string
}

export type IntakeResult = { ok: true; caseId: string } | { ok: false; error: string }
export type MoveResult = { ok: true } | { ok: false; reason: string }

/**
 * Manual moves between states. RELEASED is reachable only through `release()` (it runs the
 * consent, risk-tick and wording checks), and APPROVED only as the first half of that action.
 */
export const ALLOWED_TRANSITIONS: Readonly<Record<CaseState, readonly CaseState[]>> = {
  DETECTED: ['INVESTIGATING', 'CLOSED'],
  INVESTIGATING: ['WAITING_FOR_CUSTOMER', 'EVALUATING', 'CLOSED'],
  WAITING_FOR_CUSTOMER: ['INVESTIGATING', 'EVALUATING', 'CLOSED'],
  EVALUATING: ['WAITING_FOR_CUSTOMER', 'PENDING_RM_REVIEW', 'CLOSED'],
  PENDING_RM_REVIEW: ['EVALUATING', 'RETURNED', 'CLOSED'],
  APPROVED: ['RETURNED', 'CLOSED'],
  RELEASED: ['CLOSED'],
  RETURNED: ['INVESTIGATING', 'EVALUATING', 'CLOSED'],
  CLOSED: [],
  REVOKED: ['INVESTIGATING', 'CLOSED'],
}

/** States that need all three consent scopes active before a case may enter them. */
const NEEDS_CONSENT: readonly CaseState[] = ['EVALUATING', 'PENDING_RM_REVIEW']

export type ReleaseCheck =
  | { ok: true }
  | { ok: false; reasons: readonly string[] }

const RM_ACTOR = 'rm:RM_0412'
const DEFAULT_RM_NAME = 'Trần Minh Khoa'
const BUSINESS_TOKEN_RE = /^BIZ_[0-9A-F]{4}$/

/** Audit actor of the signed-in staff member; falls back to the demo RM. */
function currentActor(): string {
  const user = useAuthStore.getState().user
  if (user?.role === 'rm') return `rm:${user.id}`
  if (user?.role === 'credit') return `credit:${user.id}`
  return RM_ACTOR
}

function nowIct(): string {
  return `${new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 19)}+07:00`
}

function fresh(caseId: string, state: CaseState = 'PENDING_RM_REVIEW', assignee: string | null = null): CaseRecord {
  return {
    caseId,
    state,
    ticks: {},
    draftText: null,
    edited: false,
    rationale: '',
    draftValid: true,
    assignee,
    notes: [],
    history: [{ state, at: '2026-12-03T06:00:00+07:00', by: 'system:scheduler-0600' }],
  }
}

const seedCases = (): Record<string, CaseRecord> => ({
  SME0001: fresh('SME0001', 'PENDING_RM_REVIEW', DEFAULT_RM_NAME),
  SME0009: fresh('SME0009', 'WAITING_FOR_CUSTOMER', DEFAULT_RM_NAME),
  SME1091: fresh('SME1091', 'EVALUATING', DEFAULT_RM_NAME),
  SME0007: fresh('SME0007', 'PENDING_RM_REVIEW', DEFAULT_RM_NAME),
})

interface CaseStoreState {
  byCase: Readonly<Record<string, CaseRecord>>
  /** manually created intake cases, keyed by caseId (INT-0001 ...) */
  intakes: Readonly<Record<string, IntakeCase>>
  get: (caseId: string) => CaseRecord
  setDraft: (caseId: string, text: string, byRm: boolean) => void
  toggleTick: (caseId: string, flagId: string) => void
  setRationale: (caseId: string, text: string) => void
  /** Raw state change with no guard. Prefer `moveTo` from UI code. */
  transition: (caseId: string, to: CaseState, by?: string) => void
  /** Guarded manual move that follows ALLOWED_TRANSITIONS. Never reaches RELEASED. */
  moveTo: (caseId: string, to: CaseState) => MoveResult
  checkRelease: (caseId: string) => ReleaseCheck
  /** RM sign-off: PENDING_RM_REVIEW -> APPROVED -> RELEASED in one gated action */
  release: (caseId: string) => ReleaseCheck
  returnCase: (caseId: string, reason: string) => void
  invalidate: (caseId: string, reason: string) => void
  /** Open a manual intake case. Id is INT-0001, INT-0002 ... */
  createIntake: (payload: IntakePayload) => IntakeResult
  /** Delete a manual intake case. Demo and screened cases cannot be deleted. */
  deleteIntake: (caseId: string) => boolean
  isIntake: (caseId: string) => boolean
  assign: (caseId: string, rmName: string | null) => void
  addNote: (caseId: string, text: string) => CaseNote | null
  removeNote: (caseId: string, noteId: string) => void
}

type AuditAppend = Parameters<ReturnType<typeof useAuditStore.getState>['append']>[0]

export const useCaseStore = create<CaseStoreState>()(
  persist(
    (set, get) => {
      const put = (rec: CaseRecord) => set({ byCase: { ...get().byCase, [rec.caseId]: rec } })
      const tokenOf = (caseId: string) => get().intakes[caseId]?.businessToken ?? businessToken(caseId)
      const log = (caseId: string, action: AuditAction, detail: string, actor = currentActor()) =>
        useAuditStore.getState().append({
          actor,
          actorKind: actor.startsWith('rm:') ? 'rm' : actor.startsWith('credit:') ? 'credit' : actor.startsWith('customer:') ? 'customer' : 'system',
          action,
          caseId,
          businessToken: tokenOf(caseId),
          detail,
          traceId: newTraceId(),
          consentVersion: `consent-v${useConsentStore.getState().get(caseId).version}`,
        } satisfies AuditAppend)

      return {
        byCase: seedCases(),
        intakes: {},
        get: (caseId) => get().byCase[caseId] ?? fresh(caseId, 'DETECTED'),
        isIntake: (caseId) => caseId in get().intakes,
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
        transition: (caseId, to, by = currentActor()) => {
          const cur = get().get(caseId)
          if (cur.state === to) return
          put({ ...cur, state: to, history: [...cur.history, { state: to, at: nowIct(), by }] })
          log(caseId, 'STATE_CHANGE', `${cur.state} → ${to}`, by)
        },
        moveTo: (caseId, to) => {
          const cur = get().get(caseId)
          if (cur.state === to) return { ok: false, reason: 'Hồ sơ đã ở trạng thái này.' }
          if (to === 'RELEASED' || to === 'APPROVED')
            return { ok: false, reason: 'Chỉ có thể gửi khách bằng nút "Ký duyệt và gửi" sau khi qua đủ bước kiểm tra.' }
          if (to === 'REVOKED') return { ok: false, reason: 'Trạng thái này do hệ thống đặt khi khách thu hồi đồng ý.' }
          if (!ALLOWED_TRANSITIONS[cur.state].includes(to))
            return { ok: false, reason: `Không thể chuyển từ "${CASE_STATE_LABELS[cur.state]}" sang "${CASE_STATE_LABELS[to]}".` }
          if (NEEDS_CONSENT.includes(to) && !useConsentStore.getState().canQuery(caseId))
            return { ok: false, reason: 'Khách chưa đồng ý đủ 3 phạm vi dữ liệu nên chưa thể đánh giá.' }
          get().transition(caseId, to)
          return { ok: true }
        },
        checkRelease: (caseId) => {
          const cur = get().get(caseId)
          const reasons: string[] = []
          if (!useConsentStore.getState().canQuery(caseId)) reasons.push('Đồng ý 3 phạm vi chưa hiệu lực hoặc đã bị thu hồi.')
          if (cur.state !== 'PENDING_RM_REVIEW') reasons.push(`Hồ sơ đang ở trạng thái ${CASE_STATE_LABELS[cur.state]}, chưa thể phát hành.`)
          const missing = RISK_FLAGS.filter((f) => !cur.ticks[f.id])
          if (missing.length > 0) reasons.push(`Còn ${missing.length} cờ rủi ro chưa xác nhận.`)
          if (!cur.draftValid) reasons.push('Bản nháp đã bị vô hiệu do dữ liệu hoặc đồng ý thay đổi.')
          const text = cur.draftText ?? ''
          if (containsBlockedPhrase(text)) reasons.push(`Bản nháp chứa cụm từ bị chặn: ${findBlockedPhrases(text).join(', ')}.`)
          if (text && !hasAdvisoryNotice(text)) reasons.push('Thiếu câu "Advisory output only - not a credit approval decision".')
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
          log(caseId, 'RELEASED', 'Phát hành khuyến nghị tới cổng khách hàng kèm thông báo tư vấn bắt buộc')
          useNotificationStore.getState().push({
            kind: 'case_update',
            caseId,
            title: `${tokenOf(caseId)}: khuyến nghị đã gửi khách`,
            body: 'RM đã ký duyệt nội dung. Khách xem được trong cổng khách hàng.',
          })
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
        createIntake: (p) => {
          const token = p.businessToken.trim().toUpperCase()
          if (!BUSINESS_TOKEN_RE.test(token)) return { ok: false, error: 'Mã doanh nghiệp cần có dạng BIZ_ và 4 ký tự hex, ví dụ BIZ_7F3A.' }
          if (!Number.isFinite(p.needEstimateVnd) || p.needEstimateVnd <= 0) return { ok: false, error: 'Nhu cầu vốn ước tính phải lớn hơn 0.' }
          if (!/^\d{4}-\d{2}-\d{2}$/.test(p.dueDate)) return { ok: false, error: 'Hạn xử lý chưa hợp lệ.' }
          if (p.industry.trim().length === 0) return { ok: false, error: 'Vui lòng chọn ngành.' }
          const used = Object.keys(get().intakes).map((k) => Number(k.replace('INT-', '')))
          const caseId = `INT-${String(Math.max(0, ...used) + 1).padStart(4, '0')}`
          const intake: IntakeCase = { ...p, businessToken: token, caseId, createdAt: nowIct(), createdBy: currentActor() }
          set({
            intakes: { ...get().intakes, [caseId]: intake },
            byCase: { ...get().byCase, [caseId]: fresh(caseId, 'DETECTED', useAuthStore.getState().user?.name ?? DEFAULT_RM_NAME) },
          })
          log(caseId, 'CASE_CREATED', `Tạo hồ sơ nhập tay cho ${token} (${p.segment === 'hkd' ? 'hộ kinh doanh' : 'doanh nghiệp'}), hạn xử lý ${p.dueDate}`)
          return { ok: true, caseId }
        },
        deleteIntake: (caseId) => {
          if (!(caseId in get().intakes)) return false
          const { [caseId]: _intake, ...intakes } = get().intakes
          const { [caseId]: _rec, ...byCase } = get().byCase
          void _intake
          void _rec
          log(caseId, 'CASE_DELETED', 'Xoá hồ sơ nhập tay chưa gửi khách')
          set({ intakes, byCase })
          return true
        },
        assign: (caseId, rmName) => {
          const cur = get().get(caseId)
          put({ ...cur, assignee: rmName })
          log(caseId, 'CASE_ASSIGNED', rmName ? `Giao hồ sơ cho ${rmName}` : 'Bỏ phân công hồ sơ')
        },
        addNote: (caseId, text) => {
          const body = text.trim()
          if (body.length === 0) return null
          const cur = get().get(caseId)
          const note: CaseNote = {
            id: `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
            text: body,
            by: useAuthStore.getState().user?.name ?? DEFAULT_RM_NAME,
            at: nowIct(),
          }
          put({ ...cur, notes: [...cur.notes, note] })
          log(caseId, 'NOTE_ADDED', `Thêm ghi chú nội bộ (${body.length} ký tự)`)
          return note
        },
        removeNote: (caseId, noteId) => {
          const cur = get().get(caseId)
          put({ ...cur, notes: cur.notes.filter((n) => n.id !== noteId) })
        },
      }
    },
    {
      name: storageKey('cases'),
      version: 1,
      storage: jsonStorage(),
      partialize: (s) => ({ byCase: s.byCase, intakes: s.intakes }),
    },
  ),
)

export function resetCaseStore(): void {
  useCaseStore.setState({ byCase: seedCases(), intakes: {} })
}

/* Fail-closed: any consent revocation instantly invalidates the unreleased draft.
   The counter starts from the persisted revocation count, so a reload never replays
   old revocations and re-invalidates cases. */
let seenRevocations = useConsentStore.getState().revocations.length
useConsentStore.persist.onFinishHydration((s) => {
  seenRevocations = s.revocations.length
})
useConsentStore.subscribe((s) => {
  if (!useConsentStore.persist.hasHydrated()) return
  const fresh = s.revocations.slice(seenRevocations)
  seenRevocations = s.revocations.length
  const ids = new Set(fresh.map((r) => r.caseId))
  for (const id of ids) useCaseStore.getState().invalidate(id, 'Khách thu hồi đồng ý: dừng công cụ và vô hiệu bản nháp chưa phát hành')
})
