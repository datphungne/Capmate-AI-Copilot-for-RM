import { resetAuditStore } from '../store/auditStore'
import { useAuthStore } from '../store/authStore'
import { resetCaseStore } from '../store/caseStore'
import { resetConsentStore } from '../store/consentStore'
import { resetCustomerChatStore } from '../store/customerChatStore'
import { resetNotificationStore } from '../store/notificationStore'
import { resetPrefsStore } from '../store/prefsStore'
import { resetWhatIfStore } from '../store/whatIfStore'
import { clearPersisted, simulateLatency, storageKey } from './persist'

export { simulateLatency }

export interface ResetOptions {
  /** keep the signed-in user and registered accounts (default true) */
  keepAuth?: boolean
}

/**
 * Restore the demo data: every persisted `capmate:*` store goes back to its seed and the
 * stored keys are cleared, so the next reload starts clean. The theme key is not touched.
 */
export function resetDemoData({ keepAuth = true }: ResetOptions = {}): void {
  // Consent first: its revocation list shrinks to 0 and the case store listener re-syncs its counter.
  resetConsentStore()
  resetCaseStore()
  resetAuditStore()
  resetWhatIfStore()
  resetCustomerChatStore()
  resetNotificationStore()
  resetPrefsStore()
  const authKey = storageKey('auth')
  if (!keepAuth) useAuthStore.setState({ user: null, role: null, registered: [], lastReset: null })
  clearPersisted(keepAuth ? [authKey] : [])
}
