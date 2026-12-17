import { Outlet } from 'react-router'
import { Toaster, TooltipProvider } from '@/components/ui'

/** Public shell: no app sidebar or topbar. Pages bring their own nav and footer. */
export function PublicLayout() {
  return (
    <TooltipProvider delayDuration={200}>
      <a
        href="#main"
        className="sr-only z-[60] rounded-input bg-accent px-3 py-2 text-sm font-semibold text-accent-fg focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Bỏ qua điều hướng
      </a>
      <div className="min-h-dvh overflow-x-clip bg-surface text-fg">
        <Outlet />
      </div>
      <Toaster />
    </TooltipProvider>
  )
}
