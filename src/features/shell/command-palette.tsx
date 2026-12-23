import { businessName } from '@/data/business-names'
import { FilePlus2, FolderOpen, LogOut, Moon, RefreshCw, RotateCcw, Search, Sun } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
  Kbd,
} from '@/components/ui'
import { DEMO_CASE_IDS } from '@/data/cases'
import { canAccessNav, isInternalRole, NAV_LABELS, NAV_ROUTES, ROLE_CONFIG } from '@/data/roles'
import { usePermissions } from '@/hooks/usePermissions'
import { usePortfolio } from '@/hooks/usePortfolio'
import { scanScope } from '@/data/scan-scope'
import { resolveTheme, getStoredTheme, setTheme } from '@/lib/theme'
import { useAuthStore } from '@/store/authStore'
import { CASE_STATE_LABELS, useCaseStore } from '@/store/caseStore'
import { useConsentStore } from '@/store/consentStore'
import { NAV_ICONS } from './nav-model'
import { useShellUi } from './shell-store'

const MAX_PORTFOLIO_HITS = 8

function PortfolioHits({ query, onPick }: { query: string; onPick: (id: string) => void }) {
  const state = usePortfolio()
  const consents = useConsentStore((s) => s.byCase)
  const q = query.trim().toLowerCase()
  const hits = useMemo(() => {
    if (state.status !== 'ready' || q.length < 3) return []
    const out: { id: string; token: string }[] = []
    for (const s of scanScope(state.data, consents).allowed) {
      const token = businessName(s.id)
      if (s.id.toLowerCase().includes(q) || token.toLowerCase().includes(q)) {
        out.push({ id: s.id, token })
        if (out.length >= MAX_PORTFOLIO_HITS) break
      }
    }
    return out
  }, [state, consents, q])
  if (q.length < 3) return null
  if (state.status === 'loading') return <p className="px-3 py-2 text-xs text-fg-muted">Đang tìm hồ sơ…</p>
  if (hits.length === 0) return null
  return (
    <CommandGroup heading="Hồ sơ trong phạm vi quét">
      {hits.map((h) => (
        <CommandItem key={h.id} forceMount value={`portfolio ${h.id} ${h.token}`} onSelect={() => onPick(h.id)}>
          <Search aria-hidden />
          <span className="font-figure tabular-nums">{h.id}</span>
          <span className="text-fg-muted">{h.token}</span>
        </CommandItem>
      ))}
    </CommandGroup>
  )
}

function PaletteBody() {
  const [query, setQuery] = useState('')
  const navigate = useNavigate()
  const setOpen = useShellUi((s) => s.setPaletteOpen)
  const setResetOpen = useShellUi((s) => s.setResetOpen)
  const role = useAuthStore((s) => s.role)
  const logout = useAuthStore((s) => s.logout)
  const { permissions } = usePermissions()
  const byCase = useCaseStore((s) => s.byCase)
  const intakes = useCaseStore((s) => s.intakes)
  if (!role) return null
  const cfg = ROLE_CONFIG[role]
  const canOpenCases = canAccessNav(role, 'pipeline')
  const internal = isInternalRole(role)

  const run = (fn: () => void) => {
    setOpen(false)
    fn()
  }
  const go = (to: string) => run(() => navigate(to))

  const extraCases = Object.keys(byCase).filter((id) => !DEMO_CASE_IDS.some((d) => d === id))
  const tokenOf = (id: string) => intakes[id]?.businessToken ?? businessName(id)
  const dark = resolveTheme(getStoredTheme()) === 'dark'

  return (
    <>
      <CommandInput value={query} onValueChange={setQuery} placeholder="Tìm trang, hồ sơ (ví dụ SME1091) hoặc thao tác…" />
      <CommandList>
        <CommandEmpty>Không có kết quả. Thử mã hồ sơ như SME1091 hoặc tên trang.</CommandEmpty>
        <CommandGroup heading="Điều hướng">
          {cfg.nav.map((k) => {
            const Icon = NAV_ICONS[k]
            return (
              <CommandItem key={k} value={`điều hướng ${NAV_LABELS[k]}`} onSelect={() => go(NAV_ROUTES[k])}>
                <Icon aria-hidden />
                {NAV_LABELS[k]}
              </CommandItem>
            )
          })}
        </CommandGroup>

        {canOpenCases ? (
          <>
            <CommandSeparator />
            <CommandGroup heading="Hồ sơ demo">
              {DEMO_CASE_IDS.map((id) => (
                <CommandItem key={id} value={`hồ sơ ${id} ${businessName(id)}`} onSelect={() => go(`/app/cases/${id}`)}>
                  <FolderOpen aria-hidden />
                  <span className="font-figure tabular-nums">{id}</span>
                  <span className="text-fg-muted">{businessName(id)}</span>
                  <CommandShortcut className="font-sans">{CASE_STATE_LABELS[byCase[id]?.state ?? 'DETECTED']}</CommandShortcut>
                </CommandItem>
              ))}
              {extraCases.slice(0, 6).map((id) => (
                <CommandItem key={id} value={`hồ sơ ${id} ${tokenOf(id)}`} onSelect={() => go(`/app/cases/${id}`)}>
                  <FolderOpen aria-hidden />
                  <span className="font-figure tabular-nums">{id}</span>
                  <span className="text-fg-muted">{tokenOf(id)}</span>
                  <CommandShortcut className="font-sans">{CASE_STATE_LABELS[byCase[id]?.state ?? 'DETECTED']}</CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
            {internal ? <PortfolioHits query={query} onPick={(id) => go(`/app/cases/${id}`)} /> : null}
          </>
        ) : null}

        <CommandSeparator />
        <CommandGroup heading="Hành động">
          {permissions.canManageCases ? (
            <CommandItem value="hành động tạo hồ sơ mới" onSelect={() => go('/app/pipeline?new=1')}>
              <FilePlus2 aria-hidden />
              Tạo hồ sơ mới
            </CommandItem>
          ) : null}
          {permissions.canTriage ? (
            <CommandItem value="hành động chạy lại quét 06:00" onSelect={() => go('/app/queue?rescan=1')}>
              <RefreshCw aria-hidden />
              Chạy lại quét 06:00
            </CommandItem>
          ) : null}
          <CommandItem value="hành động đổi giao diện sáng tối" onSelect={() => run(() => setTheme(dark ? 'light' : 'dark'))}>
            {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
            {dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
          </CommandItem>
          <CommandItem value="hành động khôi phục dữ liệu demo" onSelect={() => run(() => setResetOpen(true))}>
            <RotateCcw aria-hidden />
            Khôi phục dữ liệu demo
          </CommandItem>
          <CommandItem
            value="hành động đăng xuất"
            onSelect={() =>
              run(() => {
                navigate('/login', { replace: true })
                logout()
              })
            }
          >
            <LogOut aria-hidden />
            Đăng xuất
          </CommandItem>
        </CommandGroup>
      </CommandList>
      <div className="flex items-center justify-between gap-2 border-t border-border-subtle px-3 py-2 text-xs text-fg-subtle">
        <span>
          <Kbd>↑</Kbd> <Kbd>↓</Kbd> chọn · <Kbd>↵</Kbd> mở
        </span>
        <span>
          <Kbd>Esc</Kbd> đóng
        </span>
      </div>
    </>
  )
}

export function CommandPalette() {
  const open = useShellUi((s) => s.paletteOpen)
  const setOpen = useShellUi((s) => s.setPaletteOpen)
  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <PaletteBody />
    </CommandDialog>
  )
}
