import { lazy, Suspense, type ComponentType, type ReactNode } from 'react'
import { createBrowserRouter, Outlet } from 'react-router'
import { Skeleton } from '@/components/ui'
import { NotFoundPage } from '@/features/errors/not-found-page'
import { RouteErrorPage } from '@/features/errors/route-error-page'
import { AppShell } from '@/features/shell/app-shell'
import {
  DashboardGate,
  LegacyAuditRedirect,
  LegacyCaseRedirect,
  LegacyPortalRedirect,
  NavGuard,
  RequireAuth,
} from '@/features/shell/guards'
import { AuthLayout } from '@/layouts/auth-layout'
import { PublicLayout } from '@/layouts/public-layout'

function named<T extends Record<string, ComponentType>>(load: () => Promise<T>, key: keyof T & string) {
  return lazy(() => load().then((m) => ({ default: m[key] as ComponentType })))
}

const LandingPage = named(() => import('@/features/landing/landing-page'), 'LandingPage')
const LoginPage = named(() => import('@/features/auth/login-page'), 'LoginPage')
const RegisterPage = named(() => import('@/features/auth/register-page'), 'RegisterPage')
const ForgotPasswordPage = named(() => import('@/features/auth/forgot-password-page'), 'ForgotPasswordPage')
const DashboardPage = named(() => import('@/features/dashboard/dashboard-page'), 'DashboardPage')
const QueuePage = named(() => import('@/features/queue/queue-page'), 'QueuePage')
const PipelinePage = named(() => import('@/features/pipeline/pipeline-page'), 'PipelinePage')
const CaseWorkspace = named(() => import('@/features/case/case-workspace'), 'CaseWorkspace')
const ProductsPage = named(() => import('@/features/products/products-page'), 'ProductsPage')
const AuditPage = named(() => import('@/features/audit/audit-page'), 'AuditPage')
const PortalPage = named(() => import('@/features/portal/portal-page'), 'PortalPage')
const SettingsPage = named(() => import('@/features/settings/settings-page'), 'SettingsPage')

function PageSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Đang tải trang" className="space-y-6">
      <Skeleton className="h-10 w-1/2" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-card" />
        ))}
      </div>
      <Skeleton className="h-96 rounded-card" />
    </div>
  )
}

function FullSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Đang tải trang" className="min-h-dvh bg-surface p-6">
      <Skeleton className="mx-auto h-10 w-full max-w-5xl" />
    </div>
  )
}

function Lazy({ children, full = false }: { children: ReactNode; full?: boolean }) {
  return <Suspense fallback={full ? <FullSkeleton /> : <PageSkeleton />}>{children}</Suspense>
}

function Guarded({ nav, children }: { nav: Parameters<typeof NavGuard>[0]['nav']; children: ReactNode }) {
  return (
    <NavGuard nav={nav}>
      <Lazy>{children}</Lazy>
    </NavGuard>
  )
}

const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/'

export const router = createBrowserRouter(
  [
    {
      errorElement: <RouteErrorPage />,
      element: <Outlet />,
      children: [
        {
          element: <PublicLayout />,
          children: [{ path: '/', element: <Lazy full><LandingPage /></Lazy> }],
        },
        {
          element: <AuthLayout />,
          children: [
            { path: '/login', element: <Lazy full><LoginPage /></Lazy> },
            { path: '/register', element: <Lazy full><RegisterPage /></Lazy> },
            { path: '/forgot-password', element: <Lazy full><ForgotPasswordPage /></Lazy> },
          ],
        },
        {
          path: '/app',
          element: <RequireAuth />,
          children: [
            {
              element: <AppShell />,
              children: [
                { index: true, element: <DashboardGate><Lazy><DashboardPage /></Lazy></DashboardGate> },
                { path: 'queue', element: <Guarded nav="queue"><QueuePage /></Guarded> },
                { path: 'pipeline', element: <Guarded nav="pipeline"><PipelinePage /></Guarded> },
                { path: 'cases/:caseId', element: <Guarded nav="pipeline"><CaseWorkspace /></Guarded> },
                { path: 'products', element: <Guarded nav="products"><ProductsPage /></Guarded> },
                { path: 'audit', element: <Guarded nav="audit"><AuditPage /></Guarded> },
                { path: 'portal/*', element: <Guarded nav="portal"><PortalPage /></Guarded> },
                { path: 'settings', element: <Guarded nav="settings"><SettingsPage /></Guarded> },
                { path: '*', element: <NotFoundPage embedded /> },
              ],
            },
          ],
        },
        { path: '/cases/:caseId', element: <LegacyCaseRedirect /> },
        { path: '/audit', element: <LegacyAuditRedirect /> },
        { path: '/portal/*', element: <LegacyPortalRedirect /> },
        { path: '*', element: <NotFoundPage /> },
      ],
    },
  ],
  { basename },
)
