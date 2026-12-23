import { businessName } from '@/data/business-names'
import { useMemo } from 'react'
import { FileUp, Home, MessageSquareText, ShieldCheck, Store } from 'lucide-react'
import { NavLink, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router'
import { PageHeader } from '@/components/shared'
import { EmptyState, ErrorState } from '@/components/ui'
import { DEMO_ACCOUNTS } from '@/data/roles'
import { usePermissions } from '@/hooks/usePermissions'
import { useAuthStore } from '@/store/authStore'
import { usePortfolio } from '@/hooks/usePortfolio'
import { cn } from '@/lib/utils'
import { ChatPage } from './chat-page'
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
  { to: '/chat', label: 'Hỏi CapMate', Icon: MessageSquareText, end: false },
  { to: '/consent', label: 'Quyền chia sẻ', Icon: ShieldCheck, end: false },
  { to: '/upload', label: 'Giấy tờ', Icon: FileUp, end: false },
  { to: '/hkd', label: 'Hộ kinh doanh', Icon: Store, end: false },
] as const

function BusinessSwitcher({ profiles, current, onSelect }: { profiles: readonly PortalProfile[]; current: string; onSelect: (id: string) => void }) {
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="text-base font-semibold">Chọn hồ sơ để xem trước</legend>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {profiles.map((p) => {
          const selected = p.id === current
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={selected}
              onClick={() => onSelect(p.id)}
              className={cn(
                'min-h-14 min-w-44 shrink-0 rounded-lg border px-3 py-2 text-left transition-colors duration-150 sm:min-w-0 sm:flex-1',
                selected ? 'border-accent-line bg-accent-soft text-accent-soft-fg' : 'border-border-default bg-surface-raised text-fg hover:bg-surface-sunken',
              )}
            >
              <span className="block text-base font-semibold">{businessName(p.id)}</span>
              <span className={cn('block text-sm', selected ? 'text-accent-soft-fg' : 'text-fg-muted')}>{p.caption}</span>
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
    <nav aria-label="Các mục của cổng khách hàng" className="fixed inset-x-0 bottom-0 z-30 max-sm:m-0! border-t border-border-subtle bg-surface-raised pb-[env(safe-area-inset-bottom)] sm:static sm:overflow-x-auto sm:border-0 sm:bg-transparent sm:pb-0">
      <ul className="flex w-full px-1 sm:w-fit sm:min-w-max sm:gap-1 sm:rounded-card sm:border sm:border-border-subtle sm:bg-surface-raised sm:p-1">
        {NAV.filter((n) => showHkd || n.to !== '/hkd').map(({ to, label, Icon, end }) => (
          <li key={label} className="min-w-0 flex-1 sm:flex-none">
            <NavLink
              to={{ pathname: `/app/portal${to}`, search }}
              end={end}
              className={({ isActive }) =>
                cn(
                  'flex h-16 flex-col items-center justify-center gap-1 whitespace-nowrap rounded-input text-xs font-semibold transition-colors duration-150 sm:h-11 sm:flex-row sm:gap-2 sm:px-4 sm:text-[15px]',
                  showHkd && 'max-sm:text-[11px] max-sm:tracking-tight',
                  isActive ? 'text-accent sm:bg-fg sm:text-canvas' : 'text-fg-muted hover:text-fg',
                )
              }
            >
              <Icon className="size-5 sm:size-4" aria-hidden="true" />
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
    <div className="mx-auto w-full max-w-4xl space-y-4 pb-20 text-base sm:space-y-6 sm:pb-0 leading-relaxed">
      <PageHeader
        eyebrow="Cổng khách hàng"
        title="Dòng tiền của bạn"
        description={ownId ? `Xem tiền sắp tới có đủ không, hỏi trợ lý CapMate và gửi giấy tờ cho chuyên viên.` : 'Xem trước cổng khách hàng. Chọn một hồ sơ bên dưới.'}
        className="max-sm:sr-only sm:pb-5"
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
            <Route path="chat" element={<ChatPage key={profile.id} profile={profile} />} />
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
