import { Outlet } from 'react-router'
import { Toaster, ThemeToggle, TooltipProvider } from '@/components/ui'
import { AuthVisual } from '@/features/auth/auth-visual'
import { BrandLogo } from '@/features/landing/brand-logo'

/** Split screen for /login, /register and /forgot-password. No app sidebar. The visual is hidden below lg. */
export function AuthLayout() {
  return (
    <TooltipProvider delayDuration={200}>
      <div className="grid min-h-dvh bg-canvas text-fg lg:grid-cols-[minmax(28rem,5fr)_6fr]">
        <div className="flex min-w-0 flex-col px-5 py-6 sm:px-10">
          <div className="flex items-center justify-between">
            <BrandLogo />
            <ThemeToggle />
          </div>
          <main id="main" className="mx-auto flex w-full max-w-[25rem] flex-1 flex-col justify-center py-10">
            <Outlet />
          </main>
          <p className="text-center text-xs text-fg-subtle">Dữ liệu tổng hợp mô phỏng ngày 03/12/2026</p>
        </div>
        <aside aria-hidden="true" className="hidden lg:block">
          <div className="sticky top-0 h-dvh">
            <AuthVisual />
          </div>
        </aside>
      </div>
      <Toaster />
    </TooltipProvider>
  )
}
