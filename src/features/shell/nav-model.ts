import {
  Columns3,
  LayoutDashboard,
  ListChecks,
  Package,
  ScrollText,
  Settings,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'
import { NAV_LABELS, NAV_ROUTES, ROLE_CONFIG, type NavKey, type Role } from '@/data/roles'
import { usePrefsStore } from '@/store/prefsStore'

export const NAV_ICONS: Readonly<Record<NavKey, LucideIcon>> = {
  dashboard: LayoutDashboard,
  queue: ListChecks,
  pipeline: Columns3,
  products: Package,
  audit: ScrollText,
  portal: UsersRound,
  settings: Settings,
}

export interface NavGroupSpec {
  label: string
  keys: readonly NavKey[]
}

export const NAV_GROUPS: readonly NavGroupSpec[] = [
  { label: 'Làm việc', keys: ['dashboard', 'queue', 'pipeline'] },
  { label: 'Tra cứu', keys: ['products', 'audit'] },
  { label: 'Khách hàng', keys: ['portal'] },
]

export function navItemActive(key: NavKey, pathname: string): boolean {
  const route = NAV_ROUTES[key]
  if (key === 'dashboard') return pathname === '/app' || pathname === '/app/'
  if (key === 'pipeline' && pathname.startsWith('/app/cases/')) return true
  return pathname === route || pathname.startsWith(`${route}/`)
}

/** Where a role lands after sign-in or a role switch. Honors the saved preference when the role may open it. */
export function landingFor(role: Role): string {
  const cfg = ROLE_CONFIG[role]
  const pref = usePrefsStore.getState().landingRoute
  if (pref) {
    const allowed = cfg.nav.some((k) => pref === NAV_ROUTES[k] || pref.startsWith(`${NAV_ROUTES[k]}/`))
    if (allowed) return pref
  }
  return cfg.landingRoute
}

export { NAV_LABELS, NAV_ROUTES }
