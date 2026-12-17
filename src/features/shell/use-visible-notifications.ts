import { useMemo } from 'react'
import { useNotificationStore, type AppNotification, type NotificationKind } from '@/store/notificationStore'
import { usePrefsStore, type NotificationPrefs } from '@/store/prefsStore'

const KIND_PREF: Readonly<Record<NotificationKind, keyof NotificationPrefs | null>> = {
  due_soon: 'dueSoon',
  draft_pending: 'draftPending',
  consent_revoked: 'consentChange',
  document_uploaded: 'documentUploaded',
  case_update: null,
}

/** Notifications filtered by the kinds the user switched on in Settings. */
export function useVisibleNotifications(): { items: readonly AppNotification[]; unread: number } {
  const items = useNotificationStore((s) => s.items)
  const prefs = usePrefsStore((s) => s.notifications)
  return useMemo(() => {
    const visible = items.filter((n) => {
      const key = KIND_PREF[n.kind]
      return key === null || prefs[key]
    })
    return { items: visible, unread: visible.filter((n) => !n.read).length }
  }, [items, prefs])
}
