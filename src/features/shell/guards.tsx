import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation, useParams } from 'react-router'
import { canAccessNav, isInternalRole, ROLE_CONFIG, type NavKey } from '@/data/roles'
import { ForbiddenPage } from '@/features/errors/forbidden-page'
import { useAuthStore } from '@/store/authStore'

/** Sends signed-out visitors to /login and remembers where they were going. */
export function RequireAuth() {
  const user = useAuthStore((s) => s.user)
  const { pathname, search } = useLocation()
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(`${pathname}${search}`)}`} replace />
  return <Outlet />
}

/** Renders the child only when the signed-in role may use this navigation entry. */
export function NavGuard({ nav, children }: { nav: NavKey; children: ReactNode }) {
  const role = useAuthStore((s) => s.role)
  return canAccessNav(role, nav) ? <>{children}</> : <ForbiddenPage />
}

/** `/app` index: staff see the dashboard, customer roles go to their own landing page. */
export function DashboardGate({ children }: { children: ReactNode }) {
  const role = useAuthStore((s) => s.role)
  if (role && !isInternalRole(role)) return <Navigate to={ROLE_CONFIG[role].landingRoute} replace />
  return <NavGuard nav="dashboard">{children}</NavGuard>
}

/** `/cases/:caseId` -> `/app/cases/:caseId`, keeping the query string. */
export function LegacyCaseRedirect() {
  const { caseId = '' } = useParams()
  const { search, hash } = useLocation()
  return <Navigate to={`/app/cases/${encodeURIComponent(caseId)}${search}${hash}`} replace />
}

/** `/audit` -> `/app/audit`. */
export function LegacyAuditRedirect() {
  const { search } = useLocation()
  return <Navigate to={`/app/audit${search}`} replace />
}

/** `/portal/*` -> `/app/portal/*`. */
export function LegacyPortalRedirect() {
  const { '*': rest = '' } = useParams()
  const { search } = useLocation()
  return <Navigate to={`/app/portal${rest ? `/${rest}` : ''}${search}`} replace />
}
