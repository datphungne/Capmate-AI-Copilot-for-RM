import { withBusinessName } from '@/data/business-names'
import { STORAGE_PREFIX } from './persist'
import { toast } from '@/components/ui'
import { useAdviceRequestStore } from '@/store/adviceRequestStore'
import { useAuditStore } from '@/store/auditStore'
import { useCaseStore } from '@/store/caseStore'
import { useNotificationStore } from '@/store/notificationStore'

/**
 * Keeps an open RM workspace and an open customer portal in step: when another tab writes one of
 * these shared stores, this tab reloads it from storage. Auth and per-user preferences are never synced.
 * New notifications that arrive this way pop up as a toast in the bank workspace (not in the portal).
 */
const SYNCED: Readonly<Record<string, { persist: { rehydrate: () => Promise<void> | void } }>> = {
  'advice-requests': useAdviceRequestStore,
  audit: useAuditStore,
  cases: useCaseStore,
  notifications: useNotificationStore,
}

function storeName(key: string): string | null {
  if (!key.startsWith(STORAGE_PREFIX)) return null
  return key.slice(STORAGE_PREFIX.length).replace(/:v\d+$/, '')
}

async function reload(name: string): Promise<void> {
  const store = SYNCED[name]
  if (!store) return
  const before = new Set(useNotificationStore.getState().items.map((n) => n.id))
  await store.persist.rehydrate()
  if (name !== 'notifications' || window.location.pathname.includes('/portal')) return
  for (const n of useNotificationStore.getState().items) if (!before.has(n.id) && !n.read) toast.info(withBusinessName(n.title, n.caseId), n.body)
}

export function initCrossTabSync(): void {
  window.addEventListener('storage', (event) => {
    const name = event.key ? storeName(event.key) : null
    if (!name) return
    reload(name).catch((error: unknown) => {
      console.warn('[cross-tab-sync] could not reload', name, error)
    })
  })
}
