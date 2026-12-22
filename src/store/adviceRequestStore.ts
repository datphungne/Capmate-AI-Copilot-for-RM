import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { jsonStorage, storageKey } from '../lib/persist'

/**
 * SME-initiated advice requests ("Nhờ tư vấn"): the second entry door of the product direction.
 * The client sends the file Mate already analysed and picks a call time; the RM inbox
 * shows it next to the cases the agent detected.
 */
export type CallSlot = 'tomorrow_am' | 'tomorrow_pm' | 'this_week' | 'rm_choose'

export const CALL_SLOT_LABELS: Readonly<Record<CallSlot, string>> = {
  tomorrow_am: 'Sáng mai, 9:00 - 11:00',
  tomorrow_pm: 'Chiều mai, 14:00 - 16:00',
  this_week: 'Trong tuần này',
  rm_choose: 'Chuyên viên chọn giờ giúp tôi',
}

export const ASK_TOPICS = ['Có cần vay không', 'Vay bao nhiêu, khi nào', 'Cách không cần vay', 'Giấy tờ cần chuẩn bị'] as const
export type AskTopic = (typeof ASK_TOPICS)[number]

export interface AdviceRequest {
  caseId: string
  token: string
  slot: CallSlot
  topics: readonly AskTopic[]
  note: string
  /** ISO +07:00 */
  at: string
  /** RM has opened it */
  seen: boolean
}

interface AdviceRequestState {
  byCase: Readonly<Record<string, AdviceRequest>>
  request: (r: Omit<AdviceRequest, 'at' | 'seen'>) => AdviceRequest
  markSeen: (caseId: string) => void
  cancel: (caseId: string) => void
}

function nowIct(): string {
  const ms = Date.now() + 7 * 3_600_000
  return `${new Date(ms).toISOString().slice(0, 19)}+07:00`
}

/** One seeded request so the RM inbox shows both doors on first load. */
const SEED: Readonly<Record<string, AdviceRequest>> = {
  SME0964: {
    caseId: 'SME0964',
    token: '',
    slot: 'tomorrow_am',
    topics: ['Cách không cần vay'],
    note: 'Tiền đang dư, muốn hỏi nên để thế nào cho hợp lý.',
    at: '2026-12-17T07:40:00+07:00',
    seen: false,
  },
}

export const useAdviceRequestStore = create<AdviceRequestState>()(
  persist(
    (set, get) => ({
      byCase: SEED,
      request: (r) => {
        const item: AdviceRequest = { ...r, note: r.note.trim().slice(0, 300), at: nowIct(), seen: false }
        set({ byCase: { ...get().byCase, [r.caseId]: item } })
        return item
      },
      markSeen: (caseId) => {
        const cur = get().byCase[caseId]
        if (cur && !cur.seen) set({ byCase: { ...get().byCase, [caseId]: { ...cur, seen: true } } })
      },
      cancel: (caseId) => {
        set({ byCase: Object.fromEntries(Object.entries(get().byCase).filter(([id]) => id !== caseId)) })
      },
    }),
    { name: storageKey('advice-requests'), version: 1, storage: jsonStorage(), partialize: (s) => ({ byCase: s.byCase }) },
  ),
)
