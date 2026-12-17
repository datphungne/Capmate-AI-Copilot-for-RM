import { ClipboardList, Gauge, ScrollText, Store, Menu } from 'lucide-react'
import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { Sheet, SheetContent, SheetTitle, SheetTrigger, ThemeToggle, Toaster, TooltipProvider, Button } from '@/components/ui'
import { cn } from '@/lib/utils'

const NAV = [
  { to: '/', label: 'Hàng đợi 06:00', icon: Gauge, end: true },
  { to: '/cases/SME0001', label: 'Hồ sơ đang mở', icon: ClipboardList, end: false, match: '/cases' },
  { to: '/audit', label: 'Nhật ký WORM', icon: ScrollText, end: false },
  { to: '/portal', label: 'Client Portal', icon: Store, end: false },
] as const

function NavItems({ onNavigate }: { onNavigate?: () => void }) {
  const { pathname } = useLocation()
  return (
    <nav aria-label="Điều hướng chính" className="flex flex-col gap-1">
      {NAV.map((item) => {
        const Icon = item.icon
        const forceActive = 'match' in item && pathname.startsWith(item.match)
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'group flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                isActive || forceActive
                  ? 'bg-secondary text-secondary-fg'
                  : 'text-fg-muted hover:bg-surface-sunken hover:text-fg',
              )
            }
          >
            <Icon aria-hidden className="size-4 shrink-0" />
            {item.label}
          </NavLink>
        )
      })}
    </nav>
  )
}

function Brand() {
  return (
    <div className="flex items-baseline gap-2">
      <span className="font-display text-2xl text-fg">CapMate</span>
      <span className="rounded-xs bg-accent px-1.5 py-0.5 text-2xs font-semibold uppercase tracking-wider text-accent-fg">RM</span>
    </div>
  )
}

export function AppLayout() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const section = pathname.split('/')[1] ?? ''
  return (
    <TooltipProvider delayDuration={250}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface-raised focus:px-3 focus:py-2 focus:shadow-lg"
      >
        Bỏ qua tới nội dung chính
      </a>
      <div className="min-h-dvh bg-surface text-fg lg:grid lg:grid-cols-[248px_1fr]">
        <aside className="sticky top-0 hidden h-dvh flex-col justify-between border-r border-border-subtle bg-surface-raised px-4 py-6 lg:flex">
          <div className="space-y-8">
            <Brand />
            <NavItems />
          </div>
          <div className="space-y-4">
            <div className="rounded-md bg-surface-sunken p-3 text-xs text-fg-muted">
              <div className="font-semibold text-fg">RM_0412 · Chi nhánh Hà Nội</div>
              Snapshot 03/12/2026 · 1.350 hồ sơ
            </div>
            <ThemeToggle />
          </div>
        </aside>

        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border-subtle bg-surface/90 px-4 py-3 backdrop-blur lg:hidden">
          <Brand />
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Mở menu điều hướng">
                <Menu aria-hidden className="size-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 space-y-6">
              <SheetTitle className="sr-only">Điều hướng</SheetTitle>
              <Brand />
              <NavItems onNavigate={() => setOpen(false)} />
              <ThemeToggle />
            </SheetContent>
          </Sheet>
        </header>

        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1440px] px-4 py-6 outline-none sm:px-6 lg:px-10 lg:py-10">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={section}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <Toaster />
    </TooltipProvider>
  )
}
