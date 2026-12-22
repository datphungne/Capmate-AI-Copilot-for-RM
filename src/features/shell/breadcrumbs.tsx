import { Fragment } from 'react'
import { Link, useLocation } from 'react-router'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui'
import { businessToken } from '@/data/cases'
import { isInternalRole, NAV_LABELS } from '@/data/roles'
import { useAuthStore } from '@/store/authStore'
import { useCaseStore } from '@/store/caseStore'

interface Crumb {
  label: string
  to?: string
  mono?: boolean
}

const PORTAL_LABELS: Readonly<Record<string, string>> = {
  chat: 'Hỏi trợ lý AI',
  consent: 'Đồng ý dữ liệu',
  upload: 'Tải chứng từ',
  hkd: 'Hộ kinh doanh',
}

function useCrumbs(): Crumb[] {
  const { pathname } = useLocation()
  const role = useAuthStore((s) => s.role)
  const intakes = useCaseStore((s) => s.intakes)
  const parts = pathname.replace(/\/+$/, '').split('/').filter(Boolean)
  const root: Crumb[] = isInternalRole(role) ? [{ label: NAV_LABELS.dashboard, to: '/app' }] : []
  const [, section, a] = parts
  if (!section) return [{ label: NAV_LABELS.dashboard }]
  switch (section) {
    case 'queue':
    case 'pipeline':
    case 'products':
    case 'audit':
    case 'settings':
      return [...root, { label: NAV_LABELS[section] }]
    case 'cases': {
      const id = a ? decodeURIComponent(a) : ''
      const token = intakes[id]?.businessToken ?? (id ? businessToken(id) : '')
      return [...root, { label: 'Hồ sơ', to: '/app/pipeline' }, { label: token || 'Hồ sơ', mono: true }]
    }
    case 'portal': {
      const sub = a ? PORTAL_LABELS[a] : undefined
      return sub ? [...root, { label: NAV_LABELS.portal, to: '/app/portal' }, { label: sub }] : [...root, { label: NAV_LABELS.portal }]
    }
    default:
      return [...root, { label: 'Không tìm thấy' }]
  }
}

export function Breadcrumbs() {
  const crumbs = useCrumbs()
  return (
    <Breadcrumb className="min-w-0">
      <BreadcrumbList className="flex-nowrap">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1
          return (
            <Fragment key={`${c.label}-${i}`}>
              <BreadcrumbItem className={last ? 'min-w-0' : 'hidden shrink-0 sm:inline-flex'}>
                {last || !c.to ? (
                  <BreadcrumbPage className={c.mono ? 'truncate font-mono' : 'truncate'}>{c.label}</BreadcrumbPage>
                ) : (
                  <BreadcrumbLink asChild>
                    <Link to={c.to}>{c.label}</Link>
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
              {last ? null : <BreadcrumbSeparator className="hidden sm:block" />}
            </Fragment>
          )
        })}
      </BreadcrumbList>
    </Breadcrumb>
  )
}
