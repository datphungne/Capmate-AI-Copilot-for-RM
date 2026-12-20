import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  type ChatIntent,
  type CustomerChatContext,
  type CustomerChatSuggestedAction,
  maskPiiText,
  replyToCustomerMessage,
} from '../engine/customerChat'
import { jsonStorage, storageKey } from '../lib/persist'
import { newTraceId, useAuditStore } from './auditStore'
import { useConsentStore } from './consentStore'

export interface ChatMessage {
  id: string
  role: 'customer' | 'agent'
  text: string
  ts: string
  intent?: ChatIntent
  factIds?: readonly string[]
  blockedWordingStripped?: boolean
  guardrails?: readonly string[]
  suggestedAction?: CustomerChatSuggestedAction | null
  quickReplies?: readonly string[]
}

interface CustomerChatState {
  byCase: Readonly<Record<string, readonly ChatMessage[]>>
  sendMessage: (
    caseId: string,
    rawText: string,
    ctx: CustomerChatContext,
  ) => { userMsg: ChatMessage; agentMsg: ChatMessage } | null
  clearConversation: (caseId: string) => void
}

let msgSeq = 0

function nextMsgId(prefix: 'u' | 'a'): string {
  msgSeq += 1
  return `chat-${prefix}-${Date.now().toString(36)}-${msgSeq}`
}

/** ISO timestamp in +07:00 using the real clock (offset applied manually, no TZ dependency). */
function nowIct(): string {
  const ms = Date.now() + 7 * 3_600_000
  return `${new Date(ms).toISOString().slice(0, 19)}+07:00`
}

export const useCustomerChatStore = create<CustomerChatState>()(
  persist(
    (set, get) => ({
      byCase: {},
      sendMessage: (caseId, rawText, ctx) => {
        const trimmed = rawText.trim().slice(0, 500)
        if (trimmed.length === 0) return null

        const at = nowIct()
        const reply = replyToCustomerMessage(trimmed, ctx)
        const userMsg: ChatMessage = {
          id: nextMsgId('u'),
          role: 'customer',
          text: trimmed,
          ts: at,
        }
        const agentMsg: ChatMessage = {
          id: nextMsgId('a'),
          role: 'agent',
          text: reply.text,
          ts: at,
          intent: reply.intent,
          factIds: reply.factIds,
          blockedWordingStripped: reply.blockedWordingStripped,
          guardrails: reply.guardrails,
          suggestedAction: reply.suggestedAction ?? null,
          quickReplies: reply.quickReplies,
        }

        const existing = get().byCase[caseId] ?? []
        set({
          byCase: {
            ...get().byCase,
            [caseId]: [...existing, userMsg, agentMsg],
          },
        })

        const maskedPreview = maskPiiText(trimmed).slice(0, 120)
        const guardrailSummary = reply.guardrails.length > 0 ? reply.guardrails.join(', ') : 'chuẩn'
        useAuditStore.getState().append({
          ts: at,
          actor: `customer:${ctx.profile.token}`,
          actorKind: 'customer',
          action: 'CUSTOMER_CHAT',
          caseId,
          businessToken: ctx.profile.token,
          detail: `Hỏi AI Agent [${reply.intent}]: "${maskedPreview}" · Guardrails: ${guardrailSummary} · ${reply.factIds.length} fact_id`,
          traceId: newTraceId(),
          consentVersion: `consent-v${useConsentStore.getState().get(caseId).version}`,
        })

        return { userMsg, agentMsg }
      },
      clearConversation: (caseId) => {
        const next = { ...get().byCase }
        delete next[caseId]
        set({ byCase: next })
      },
    }),
    {
      name: storageKey('customer-chat'),
      version: 1,
      storage: jsonStorage(),
      partialize: (s) => ({ byCase: s.byCase }),
    },
  ),
)

export function resetCustomerChatStore(): void {
  msgSeq = 0
  useCustomerChatStore.setState({ byCase: {} })
}
