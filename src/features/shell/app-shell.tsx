import { motion, useReducedMotion } from 'motion/react'
import { useEffect } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  Toaster,
  TooltipProvider,
  toast,
} from '@/components/ui'
import { ConfirmDialog } from '@/components/shared'
import { resetAllDemoData } from '@/features/settings/profile-store'
import { useAuthStore } from '@/store/authStore'
import { usePrefsStore } from '@/store/prefsStore'
import { CommandPalette } from './command-palette'
import { landingFor } from './nav-model'
import { useShellUi } from './shell-store'
import { Sidebar } from './sidebar'
import { Topbar } from './topbar'
import './shell.css'

function isEditable(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false
  return t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT'
}

function useShellShortcuts() {
  const toggleSidebar = usePrefsStore((s) => s.toggleSidebar)
  const togglePalette = useShellUi((s) => s.togglePalette)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return
      const k = e.key.toLowerCase()
      if (k === 'k') {
        e.preventDefault()
        togglePalette()
      } else if (k === 'b' && !isEditable(e.target)) {
        e.preventDefault()
        toggleSidebar()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleSidebar, togglePalette])
}

export function AppShell() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const collapsed = usePrefsStore((s) => s.sidebarCollapsed)
  const density = usePrefsStore((s) => s.density)
  const role = useAuthStore((s) => s.role)
  const mobileOpen = useShellUi((s) => s.mobileNavOpen)
  const setMobileOpen = useShellUi((s) => s.setMobileNavOpen)
  const resetOpen = useShellUi((s) => s.resetOpen)
  const setResetOpen = useShellUi((s) => s.setResetOpen)
  useShellShortcuts()

  useEffect(() => {
    setMobileOpen(false)
  }, [pathname, setMobileOpen])

  const pageKey = pathname.split('/').slice(0, 3).join('/')

  const confirmReset = () => {
    resetAllDemoData()
    toast.success('Đã khôi phục dữ liệu demo', 'Hồ sơ, đồng ý, nhật ký và tuỳ chọn đã về trạng thái ban đầu.')
    const r = useAuthStore.getState().role
    navigate(r ? landingFor(r) : '/login', { replace: true })
  }

  return (
    <TooltipProvider delayDuration={200}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-input focus:bg-elevated focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:shadow-lg"
      >
        Bỏ qua tới nội dung chính
      </a>
      <div data-density={density} className="min-h-dvh bg-surface text-fg">
        <aside
          aria-label="Thanh bên"
          className={`fixed inset-y-0 left-0 z-40 hidden border-r border-border-subtle lg:block ${collapsed ? 'w-[72px]' : 'w-[248px]'}`}
        >
          <Sidebar collapsed={collapsed} withToggle />
        </aside>

        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent side="left" className="w-[min(18rem,86vw)] gap-0 p-0 [&>button]:hidden">
            <SheetTitle className="sr-only">Điều hướng</SheetTitle>
            <SheetDescription className="sr-only">Các trang theo vai trò {role ?? ''}</SheetDescription>
            <Sidebar collapsed={false} onNavigate={() => setMobileOpen(false)} />
          </SheetContent>
        </Sheet>

        <div className={collapsed ? 'lg:pl-[72px]' : 'lg:pl-[248px]'}>
          <Topbar />
          <main id="main" data-shell-main tabIndex={-1} className="mx-auto w-full max-w-[1320px] px-4 py-6 outline-none sm:px-6 sm:py-8 lg:px-10 lg:py-10">
            <motion.div
              key={pageKey}
              initial={{ opacity: reduce ? 1 : 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: reduce ? 0 : 0.15, ease: 'easeOut' }}
            >
              <Outlet />
            </motion.div>
          </main>
        </div>
      </div>

      <CommandPalette />
      <Toaster />
      <ConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title="Khôi phục dữ liệu demo?"
        description="Hồ sơ, đồng ý dữ liệu, nhật ký, thông báo và tuỳ chọn sẽ về trạng thái ban đầu. Tài khoản đang đăng nhập được giữ lại."
        confirmLabel="Khôi phục"
        destructive
        onConfirm={confirmReset}
      />
    </TooltipProvider>
  )
}
