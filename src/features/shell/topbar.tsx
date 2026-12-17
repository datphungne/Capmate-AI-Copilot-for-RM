import { Menu, Search } from 'lucide-react'
import { Button, Kbd, Tooltip, TooltipContent, TooltipTrigger, ThemeToggle } from '@/components/ui'
import { Breadcrumbs } from './breadcrumbs'
import { NotificationsPopover } from './notifications-popover'
import { useShellUi } from './shell-store'
import { UserMenu } from './user-menu'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform)
export const PALETTE_KEYS = isMac ? '⌘K' : 'Ctrl K'

export function Topbar() {
  const setMobileNavOpen = useShellUi((s) => s.setMobileNavOpen)
  const setPaletteOpen = useShellUi((s) => s.setPaletteOpen)
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border-subtle bg-surface/80 px-3 backdrop-blur-md sm:gap-3 sm:px-6 lg:px-8">
      <Button variant="ghost" size="icon-sm" className="lg:hidden" aria-label="Mở menu điều hướng" onClick={() => setMobileNavOpen(true)}>
        <Menu aria-hidden />
      </Button>
      <div className="min-w-0 flex-1">
        <Breadcrumbs />
      </div>
      <Button
        variant="outline"
        size="sm"
        aria-label={`Mở bảng lệnh, phím tắt ${PALETTE_KEYS}`}
        aria-keyshortcuts="Control+K Meta+K"
        onClick={() => setPaletteOpen(true)}
        className="hidden w-56 justify-start gap-2 font-normal text-fg-muted md:inline-flex"
      >
        <Search aria-hidden />
        <span className="flex-1 truncate text-left">Tìm hồ sơ, trang, lệnh</span>
        <Kbd>{PALETTE_KEYS}</Kbd>
      </Button>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon-sm" className="md:hidden" aria-label="Tìm hồ sơ, trang, lệnh" onClick={() => setPaletteOpen(true)}>
            <Search aria-hidden />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Tìm kiếm</TooltipContent>
      </Tooltip>
      <NotificationsPopover />
      <ThemeToggle className="hidden md:inline-flex" />
      <UserMenu />
    </header>
  )
}
