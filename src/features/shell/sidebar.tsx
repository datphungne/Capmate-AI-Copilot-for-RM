import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui'
import { NAV_LABELS, NAV_ROUTES, ROLE_CONFIG, type NavKey } from '@/data/roles'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'
import { usePrefsStore } from '@/store/prefsStore'
import { useProfile } from '@/features/settings/profile-store'
import { Brand } from './brand'
import { NAV_GROUPS, NAV_ICONS, navItemActive } from './nav-model'
import { useNavCounts } from './use-nav-counts'

interface SidebarProps {
  /** icon-only mode (desktop rail). The mobile drawer always passes false. */
  collapsed: boolean
  onNavigate?: () => void
  /** shows the collapse toggle (desktop only) */
  withToggle?: boolean
}

function NavLinkItem({ navKey, collapsed, count, onNavigate }: { navKey: NavKey; collapsed: boolean; count: number | undefined; onNavigate?: () => void }) {
  const { pathname } = useLocation()
  const Icon = NAV_ICONS[navKey]
  const active = navItemActive(navKey, pathname)
  const label = NAV_LABELS[navKey]
  const link = (
    <Link
      to={NAV_ROUTES[navKey]}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      aria-label={collapsed ? (count ? `${label}, ${count} mục` : label) : undefined}
      className={cn(
        'group relative flex h-9 items-center gap-3 rounded-input text-sm font-medium transition-colors duration-150',
        collapsed ? 'justify-center px-0' : 'px-3',
        active ? 'bg-accent-soft text-accent-soft-fg' : 'text-fg-muted hover:bg-surface-sunken hover:text-fg',
      )}
    >
      <Icon aria-hidden className="size-4 shrink-0" />
      {collapsed ? null : <span className="min-w-0 flex-1 truncate">{label}</span>}
      {count ? (
        collapsed ? (
          <span aria-hidden className="absolute right-1.5 top-1.5 size-2 rounded-full bg-accent" />
        ) : (
          <span className="rounded-badge bg-surface-sunken px-1.5 font-mono text-2xs font-semibold tabular-nums text-fg-muted group-aria-[current=page]:bg-elevated">
            {count}
          </span>
        )
      ) : null}
    </Link>
  )
  if (!collapsed) return link
  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right">{count ? `${label} · ${count}` : label}</TooltipContent>
    </Tooltip>
  )
}

export function Sidebar({ collapsed, onNavigate, withToggle = false }: SidebarProps) {
  const role = useAuthStore((s) => s.role)
  const profile = useProfile()
  const counts = useNavCounts()
  const toggle = usePrefsStore((s) => s.toggleSidebar)
  if (!role) return null
  const cfg = ROLE_CONFIG[role]
  const allowed = new Set<NavKey>(cfg.nav)
  const groups = NAV_GROUPS.map((g) => ({ ...g, keys: g.keys.filter((k) => allowed.has(k)) })).filter((g) => g.keys.length > 0)

  const roleCard = (
    <div
      className={cn(
        'rounded-card border border-border-subtle bg-elevated',
        collapsed ? 'flex size-9 items-center justify-center font-mono text-2xs font-semibold text-accent-soft-fg' : 'px-3 py-2.5',
      )}
    >
      {collapsed ? (
        <span aria-hidden>{cfg.shortLabel.slice(0, 2).toUpperCase()}</span>
      ) : (
        <>
          <p className="text-2xs font-semibold uppercase tracking-wider text-fg-subtle">Vai trò</p>
          <p className="truncate text-sm font-semibold text-fg">{cfg.label}</p>
          <p className="truncate text-xs text-fg-muted">{profile?.branch ?? ''}</p>
        </>
      )}
    </div>
  )

  return (
    <div className="flex h-full min-h-0 flex-col bg-panel">
      <div className={cn('flex h-14 shrink-0 items-center', collapsed ? 'justify-center' : 'px-4')}>
        <Link to="/app" onClick={onNavigate} aria-label="CapMate, về tổng quan" className="rounded-input">
          <Brand mark={collapsed} />
        </Link>
      </div>

      <div className={cn('shrink-0 pb-3', collapsed ? 'flex justify-center' : 'px-3')}>
        {collapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <div tabIndex={0} role="img" aria-label={`${cfg.label}, ${profile?.branch ?? ''}`} className="rounded-card">
                {roleCard}
              </div>
            </TooltipTrigger>
            <TooltipContent side="right">
              {cfg.label} · {profile?.branch}
            </TooltipContent>
          </Tooltip>
        ) : (
          roleCard
        )}
      </div>

      <nav aria-label="Điều hướng chính" className={cn('min-h-0 flex-1 space-y-4 overflow-y-auto pb-3', collapsed ? 'px-2' : 'px-3')}>
        {groups.map((g) => (
          <div key={g.label} className="space-y-1">
            {collapsed ? (
              <div aria-hidden className="mx-2 h-px bg-border-subtle" />
            ) : (
              <p className="px-3 pb-1 text-2xs font-semibold uppercase tracking-wider text-fg-subtle">{g.label}</p>
            )}
            {g.keys.map((k) => (
              <NavLinkItem key={k} navKey={k} collapsed={collapsed} count={counts[k]} onNavigate={onNavigate} />
            ))}
          </div>
        ))}
      </nav>

      <div className={cn('shrink-0 space-y-1 border-t border-border-subtle py-3', collapsed ? 'px-2' : 'px-3')}>
        {allowed.has('settings') ? <NavLinkItem navKey="settings" collapsed={collapsed} count={undefined} onNavigate={onNavigate} /> : null}
        {withToggle ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={toggle}
                aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
                aria-keyshortcuts="Control+B Meta+B"
                className={cn(
                  'flex h-9 w-full items-center gap-3 rounded-input text-sm font-medium text-fg-muted transition-colors duration-150 hover:bg-surface-sunken hover:text-fg',
                  collapsed ? 'justify-center' : 'px-3',
                )}
              >
                {collapsed ? <PanelLeftOpen aria-hidden className="size-4" /> : <PanelLeftClose aria-hidden className="size-4" />}
                {collapsed ? null : <span className="flex-1 truncate text-left">Thu gọn</span>}
                {collapsed ? null : <span className="font-mono text-2xs text-fg-subtle">Ctrl B</span>}
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">{collapsed ? 'Mở rộng' : 'Thu gọn'} (Ctrl/⌘ + B)</TooltipContent>
          </Tooltip>
        ) : null}
      </div>
    </div>
  )
}
