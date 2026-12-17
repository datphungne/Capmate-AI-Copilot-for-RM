import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { jsonStorage, storageKey } from '../lib/persist'
import { useConsentStore } from './consentStore'

export type NotificationKind = 'due_soon' | 'draft_pending' | 'consent_revoked' | 'document_uploaded' | 'case_update'

export const NOTIFICATION_KIND_LABELS: Readonly<Record<NotificationKind, string>> = {
  due_soon: 'Sắp đến hạn',
  draft_pending: 'Chờ ký duyệt',
  consent_revoked: 'Thu hồi đồng ý',
  document_uploaded: 'Chứng từ mới',
  case_update: 'Cập nhật hồ sơ',
}

export interface AppNotification {
  id: string
  kind: NotificationKind
  caseId: string | null
  title: string
  body: string
  /** ISO timestamp (+07:00) */
  at: string
  read: boolean
  /** in-app route to open */
  href: string | null
}

export type NotificationDraft = Omit<AppNotification, 'id' | 'at' | 'read' | 'href'> & { at?: string; href?: string | null }

interface NotificationState {
  items: readonly AppNotification[]
  push: (n: NotificationDraft) => AppNotification
  markRead: (id: string) => void
  markAllRead: () => void
  unreadCount: () => number
}

function nowIct(): string {
  return `${new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 19)}+07:00`
}

const DEMO_CASE_RE = /^SME(0009|1091|0007|0001)$/

const n = (id: string, kind: NotificationKind, caseId: string | null, title: string, body: string, at: string, read = false): AppNotification => ({
  id,
  kind,
  caseId,
  title,
  body,
  at,
  read,
  href: caseId ? (DEMO_CASE_RE.test(caseId) ? `/app/cases/${caseId}` : '/app/audit') : null,
})

/** Seeded from the four demo cases and the audit seed (snapshot of 03/12/2026). */
export function seedNotifications(): AppNotification[] {
  return [
    n('ntf-seed-01', 'due_soon', 'SME0009', 'BIZ_2C91: khoản phải trả quan trọng sắp đến hạn', 'Ưu tiên P1. Cần có phản hồi của khách về công nợ trước khi chốt phương án.', '2026-12-03T09:10:00+07:00'),
    n('ntf-seed-02', 'draft_pending', 'SME0001', 'BIZ_7F3A: bản nháp chờ RM ký duyệt', 'Bản nháp khuyến nghị đã sẵn sàng. Cần xác nhận các điểm lưu ý trước khi gửi khách.', '2026-12-03T08:42:00+07:00'),
    n('ntf-seed-03', 'draft_pending', 'SME0007', 'BIZ_4E17: bản nháp chờ RM ký duyệt', 'Khoá P08 đang bật, nội dung chỉ gồm giải pháp ngoài tín dụng.', '2026-12-03T08:30:00+07:00'),
    n('ntf-seed-04', 'consent_revoked', 'SME0412', 'BIZ_A0D7: khách thu hồi đồng ý dữ liệu CIC', 'Công cụ đã dừng và bản nháp chưa phát hành bị vô hiệu hoá.', '2026-12-03T11:02:14+07:00'),
    n('ntf-seed-05', 'document_uploaded', 'SME0001', 'BIZ_7F3A: khách vừa tải lên đơn đặt hàng', 'Chứng từ DH-SME0001-01 đã được OCR, chờ khách và RM xác nhận từng trường.', '2026-12-03T10:15:00+07:00'),
    n('ntf-seed-06', 'due_soon', 'SME1091', 'BIZ_9D40: hạn nộp hồ sơ vay sắp tới', 'Hồ sơ đang ở bước đánh giá. Kiểm tra công nợ chưa khớp trước khi sang bước rà soát.', '2026-12-03T07:55:00+07:00', true),
  ]
}

export const useNotificationStore = create<NotificationState>()(
  persist(
    (set, get) => ({
      items: seedNotifications(),
      push: (draft) => {
        const item: AppNotification = {
          id: `ntf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          kind: draft.kind,
          caseId: draft.caseId,
          title: draft.title,
          body: draft.body,
          at: draft.at ?? nowIct(),
          read: false,
          href: draft.href ?? (draft.caseId && DEMO_CASE_RE.test(draft.caseId) ? `/app/cases/${draft.caseId}` : draft.caseId ? '/app/pipeline' : null),
        }
        set({ items: [item, ...get().items] })
        return item
      },
      markRead: (id) => set({ items: get().items.map((i) => (i.id === id ? { ...i, read: true } : i)) }),
      markAllRead: () => set({ items: get().items.map((i) => (i.read ? i : { ...i, read: true })) }),
      unreadCount: () => get().items.filter((i) => !i.read).length,
    }),
    {
      name: storageKey('notifications'),
      version: 1,
      storage: jsonStorage(),
      partialize: (s) => ({ items: s.items }),
    },
  ),
)

export function resetNotificationStore(): void {
  useNotificationStore.setState({ items: seedNotifications() })
}

/* A new consent revocation raises a notification. The counter starts from the persisted
   revocation count so reloading never re-notifies old events. */
let seenRevocations = useConsentStore.getState().revocations.length
useConsentStore.persist.onFinishHydration((s) => {
  seenRevocations = s.revocations.length
})
useConsentStore.subscribe((s) => {
  if (!useConsentStore.persist.hasHydrated()) return
  const fresh = s.revocations.slice(seenRevocations)
  seenRevocations = s.revocations.length
  for (const caseId of new Set(fresh.map((r) => r.caseId))) {
    useNotificationStore.getState().push({
      kind: 'consent_revoked',
      caseId,
      title: 'Khách thu hồi đồng ý dữ liệu',
      body: 'Công cụ đã dừng và bản nháp chưa phát hành bị vô hiệu hoá.',
    })
  }
})
