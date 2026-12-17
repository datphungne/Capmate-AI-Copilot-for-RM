import { useMemo } from 'react'
import type { NavKey } from '@/data/roles'
import { useCaseStore } from '@/store/caseStore'
import { useVisibleNotifications } from './use-visible-notifications'

/** Badge counts per navigation entry, aggregated live from the stores. */
export function useNavCounts(): Partial<Record<NavKey, number>> {
  const byCase = useCaseStore((s) => s.byCase)
  const { unread } = useVisibleNotifications()
  return useMemo(() => {
    const pending = Object.values(byCase).filter((c) => c.state === 'PENDING_RM_REVIEW').length
    return { dashboard: unread, pipeline: pending }
  }, [byCase, unread])
}
