import { useCaseStore } from '@/store/caseStore'
import { useConsentStore } from '@/store/consentStore'
import { useAdviceRequestStore } from '@/store/adviceRequestStore'
import { useNotificationStore } from '@/store/notificationStore'
import { useAuditStore } from '@/store/auditStore'
import { useProfileStore } from '@/features/settings/profile-store'
import { usePrefsStore } from '@/store/prefsStore'
import { useWhatIfStore } from '@/store/whatIfStore'
import { hydrateCatalogue } from '@/data/catalogue'
import { hydrateDemoAccounts, type DemoAccount } from '@/data/roles'
import { hydrateInternalAssignees } from '@/features/pipeline/pipeline-model'
import type { RawProduct } from '@/data/types'
import { hydrateDemoCaseMetadata, type DemoCaseMetadata } from '@/data/cases'

type AnyStore = { getState: () => object; setState: (value: object) => void; subscribe: (listener: () => void) => () => void }
const stores: { key: string; store: AnyStore; fields: string[] }[] = [
  { key: 'cases', store: useCaseStore as unknown as AnyStore, fields: ['byCase', 'intakes'] },
  { key: 'consent', store: useConsentStore as unknown as AnyStore, fields: ['byCase', 'revocations'] },
  { key: 'advice-requests', store: useAdviceRequestStore as unknown as AnyStore, fields: ['byCase'] },
  { key: 'notifications', store: useNotificationStore as unknown as AnyStore, fields: ['items'] },
  { key: 'audit', store: useAuditStore as unknown as AnyStore, fields: ['entries'] },
  { key: 'profile', store: useProfileStore as unknown as AnyStore, fields: ['overrides', 'sessions', 'passwordChangedAt'] },
  { key: 'prefs', store: usePrefsStore as unknown as AnyStore, fields: ['sidebarCollapsed', 'density', 'landingRoute', 'language', 'notifications', 'queuePresets'] },
  { key: 'whatif', store: useWhatIfStore as unknown as AnyStore, fields: ['byCase'] },
]

const api = import.meta.env.VITE_API_URL ?? '/api'

export async function initApiSync(): Promise<void> {
  const [productsResponse, accountsResponse, casesResponse] = await Promise.all([
    fetch(`${api}/products`), fetch(`${api}/demo-accounts`), fetch(`${api}/demo-case-metadata`),
  ])
  if (!productsResponse.ok || !accountsResponse.ok || !casesResponse.ok) throw new Error('Cannot load reference data')
  hydrateCatalogue(await productsResponse.json() as RawProduct[])
  hydrateDemoAccounts(await accountsResponse.json() as DemoAccount[])
  hydrateDemoCaseMetadata(await casesResponse.json() as DemoCaseMetadata[])
  hydrateInternalAssignees()
  await Promise.all(stores.map(async ({ key, store, fields }) => {
    const response = await fetch(`${api}/state/${key}`)
    if (!response.ok) throw new Error(`Cannot load ${key}: HTTP ${response.status}`)
    const initial = await response.json() as { data: object }
    store.setState(initial.data)
    let pending = Promise.resolve()
    store.subscribe(() => {
      const state = store.getState() as Record<string, unknown>
      const data = Object.fromEntries(fields.map((field) => [field, state[field]]))
      pending = pending.then(async () => {
        const result = await fetch(`${api}/state/${key}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) })
        if (!result.ok) throw new Error(`Cannot save ${key}: HTTP ${result.status}`)
      }).catch((error) => { console.error(error) })
    })
  }))
}
