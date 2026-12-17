import { lazy, Suspense, type ReactNode } from 'react'
import { createBrowserRouter } from 'react-router'
import { Skeleton } from '@/components/ui'
import { AppLayout } from './layout'
import { NotFound } from './not-found'

const QueuePage = lazy(() => import('@/features/queue/queue-page').then((m) => ({ default: m.QueuePage })))
const CaseWorkspace = lazy(() => import('@/features/case/case-workspace').then((m) => ({ default: m.CaseWorkspace })))
const AuditPage = lazy(() => import('@/features/audit/audit-page').then((m) => ({ default: m.AuditPage })))
const PortalPage = lazy(() => import('@/features/portal/portal-page').then((m) => ({ default: m.PortalPage })))

function RouteSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Đang tải trang" className="space-y-6">
      <Skeleton className="h-10 w-1/2" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-96 rounded-xl" />
    </div>
  )
}

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<RouteSkeleton />}>{children}</Suspense>
}

export const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { index: true, element: <Lazy><QueuePage /></Lazy> },
      { path: 'cases/:caseId', element: <Lazy><CaseWorkspace /></Lazy> },
      { path: 'audit', element: <Lazy><AuditPage /></Lazy> },
      { path: 'portal/*', element: <Lazy><PortalPage /></Lazy> },
      { path: '*', element: <NotFound /> },
    ],
  },
], { basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/' })
