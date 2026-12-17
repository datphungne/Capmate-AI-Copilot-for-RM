import { useMemo } from 'react'
import { FileUp, Home, ShieldCheck, Store } from 'lucide-react'
import { NavLink, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router'
import { PageHeader } from '@/components/shared'
import { EmptyState, ErrorState } from '@/components/ui'
import { DEMO_ACCOUNTS } from '@/data/roles'
import { usePermissions } from '@/hooks/usePermissions'
import { useAuthStore } from '@/store/authStore'
import { usePortfolio } from '@/hooks/usePortfolio'
import { cn } from '@/lib/utils'
import { ConsentPage } from './consent-page'
import { HkdPage } from './hkd-page'
import { OverviewPage } from './overview-page'
import { buildOwnProfile, buildProfiles } from './portal-data'
import type { PortalProfile } from './portal-data'
import { PortalSkeleton } from './portal-ui'
import { UploadPage } from './upload-page'

const DEFAULT_BIZ = 'SME0001'

const NAV = [
  { to: '', label: 'Tổng quan', Icon: Home, end: true },
  { to: '/consent', label: 'Đồng ý', Icon: ShieldCheck, end: false },
  { to: '/upload', label: 'Tải tài liệu', Icon: FileUp, end: false },
  { to: '/hkd', label: 'Hộ kinh doanh', Icon: Store, end: false },
] as const

function BusinessSwitcher({ profiles, current, onSelect }: { profiles: readonly PortalProfile[]; current: string; onSelect: (id: string) => void }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-base font-semibold">Chọn hồ sơ doanh nghiệp</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {profiles.map((p) => {
          const selected = p.id === current
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={selected}
              onClick={() => onSelect(p.id)}
              className={cn(
                'min-h-14 rounded-lg border px-3 py-2 text-left transition-colors duration-150',
                selected ? 'border-secondary bg-secondary-soft text-secondary-soft-fg' : 'border-border-strong bg-surface-raised text-fg hover:bg-surface-sunken',
              )}
            >
              <span className="block font-mono text-base font-semibold">{p.token}</span>
              <span className="block text-sm text-fg-muted">{p.caption}</span>
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}

function PortalNav({ showHkd }: { showHkd: boolean }) {
  const { search } = useLocation()
  return (
    <nav aria-label="Các mục của cổng khách hàng" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex min-w-max gap-1 rounded-lg bg-surface-sunken p-1">
        {NAV.filter((n) => showHkd || n.to !== '/hkd').map(({ to, label, Icon, end }) => (
          <li key={label}>
            <NavLink
              to={{ pathname: `/app/portal${to}`, search }}
              end={end}
              className={({ isActive }) =>
                cn(
                  'inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-md px-4 text-base font-semibold transition-colors duration-150',
                  isActive ? 'bg-surface-raised text-fg shadow-sm' : 'text-fg-muted hover:text-fg',
                )
              }
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}

export function PortalPage() {
  const portfolio = usePortfolio()
  const [params, setParams] = useSearchParams()

  const { permissions } = usePermissions()
  const role = useAuthStore((s) => s.role)
  const ownId = permissions.ownBusinessOnly && role ? (DEMO_ACCOUNTS[role].businessCaseId ?? null) : null

  const profiles = useMemo(() => {
    if (portfolio.status !== 'ready') return []
    const all = buildProfiles(portfolio.data)
    if (!ownId) return all
    return all.some((p) => p.id === ownId) ? all.filter((p) => p.id === ownId) : buildOwnProfile(portfolio.data, ownId)
  }, [portfolio, ownId])
  const hkd = profiles.find((p) => p.kind === 'hkd')
  const wanted = ownId ?? params.get('biz') ?? DEFAULT_BIZ
  const profile = profiles.find((p) => p.id === wanted) ?? profiles[0]

  function select(id: string) {
    const next = new URLSearchParams(params)
    next.set('biz', id)
    setParams(next, { replace: true })
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 text-base leading-relaxed">
      <PageHeader
        eyebrow="Cổng khách hàng"
        title="Xin chào, đây là hồ sơ của bạn"
        description={ownId ? `Hồ sơ ${profiles[0]?.token ?? ""}: xem dòng tiền, quản lý đồng ý và gửi tài liệu cho RM.` : "Xem trước cổng khách hàng: dòng tiền, đồng ý dữ liệu và tài liệu. Chọn một hồ sơ bên dưới."}
      />

      {portfolio.status === 'loading' ? <PortalSkeleton /> : null}

      {portfolio.status === 'error' ? <ErrorState title="Không tải được hồ sơ" description={portfolio.message} onRetry={portfolio.retry} /> : null}

      {portfolio.status === 'ready' && !profile ? (
        <EmptyState title="Chưa có hồ sơ để hiển thị" description="Dữ liệu danh mục không có hồ sơ nào khớp. Hãy thử tải lại." actionLabel="Tải lại" onAction={portfolio.retry} />
      ) : null}

      {portfolio.status === 'ready' && profile ? (
        <>
          {ownId ? null : <BusinessSwitcher profiles={profiles} current={profile.id} onSelect={select} />}
          <PortalNav showHkd={!ownId || profile.kind === 'hkd'} />
          <Routes>
            <Route index element={<OverviewPage key={profile.id} profile={profile} />} />
            <Route path="consent" element={<ConsentPage key={profile.id} profile={profile} />} />
            <Route path="upload" element={<UploadPage key={profile.id} profile={profile} />} />
            <Route path="hkd" element={<HkdPage key={profile.id} profile={profile} hkdId={hkd?.id ?? null} onSelect={select} />} />
            <Route path="*" element={<Navigate to={{ pathname: '/app/portal', search: params.toString() ? `?${params.toString()}` : '' }} replace />} />
          </Routes>
        </>
      ) : null}
    </div>
  )
}
