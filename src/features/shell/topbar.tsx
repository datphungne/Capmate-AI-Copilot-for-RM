import { Menu, Search } from 'lucide-react'
import { Button, Kbd, Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui'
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
    <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-border-subtle bg-surface-raised/95 px-3 backdrop-blur-md sm:gap-3 sm:px-6 lg:px-10">
      <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Mở menu điều hướng" onClick={() => setMobileNavOpen(true)}>
        <Menu aria-hidden />
      </Button>
      <div className="min-w-0 flex-1">
        <Breadcrumbs />
      </div>
      <button
        type="button"
        aria-label={`Tìm kiếm, phím tắt ${PALETTE_KEYS}`}
        aria-keyshortcuts="Control+K Meta+K"
        onClick={() => setPaletteOpen(true)}
        className="hidden h-10 w-72 items-center gap-2 rounded-input border border-transparent bg-surface-sunken px-3 text-sm text-fg-subtle transition-colors duration-150 ease-out hover:border-border-default hover:bg-surface-raised md:inline-flex"
      >
        <Search aria-hidden className="size-4" />
        <span className="flex-1 truncate text-left">Tìm hồ sơ hoặc trang</span>
        <Kbd>{PALETTE_KEYS}</Kbd>
      </button>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon" className="md:hidden" aria-label="Tìm hồ sơ hoặc trang" onClick={() => setPaletteOpen(true)}>
            <Search aria-hidden />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Tìm kiếm</TooltipContent>
      </Tooltip>
      <NotificationsPopover />
      <UserMenu />
    </header>
  )
}
