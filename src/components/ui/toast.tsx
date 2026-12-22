import { useEffect } from 'react'
import { create } from 'zustand'
import { cva } from 'class-variance-authority'
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

export type ToastVariant = 'success' | 'error' | 'warning' | 'info'

export type ToastItem = {
  id: string
  variant: ToastVariant
  title: string
  description?: string
  /** ms before auto-dismiss. 0 keeps the toast until closed. */
  duration: number
}

export type ToastInput = Omit<ToastItem, 'id' | 'variant' | 'duration'> & {
  variant?: ToastVariant
  duration?: number
}

type ToastStore = {
  toasts: ToastItem[]
  push: (input: ToastInput) => string
  dismiss: (id: string) => void
  clear: () => void
}

let counter = 0

export const useToastStore = create<ToastStore>((set) => ({
  toasts: [],
  push: (input) => {
    counter += 1
    const id = `toast-${counter}`
    const item: ToastItem = { id, variant: input.variant ?? 'info', duration: input.duration ?? 5000, title: input.title, description: input.description }
    set((s) => ({ toasts: [...s.toasts.slice(-3), item] }))
    return id
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  clear: () => set({ toasts: [] }),
}))

/** Imperative helper usable outside React. */
export const toast = {
  show: (input: ToastInput) => useToastStore.getState().push(input),
  success: (title: string, description?: string) => useToastStore.getState().push({ variant: 'success', title, description }),
  error: (title: string, description?: string) => useToastStore.getState().push({ variant: 'error', title, description, duration: 8000 }),
  warning: (title: string, description?: string) => useToastStore.getState().push({ variant: 'warning', title, description }),
  info: (title: string, description?: string) => useToastStore.getState().push({ variant: 'info', title, description }),
  dismiss: (id: string) => useToastStore.getState().dismiss(id),
}

const toastVariants = cva(
  'pointer-events-auto flex w-full items-start gap-3 rounded-card border bg-surface-raised p-4 shadow-lg animate-toast-in',
  {
    variants: {
      variant: {
        success: 'border-success',
        error: 'border-danger',
        warning: 'border-warning',
        info: 'border-info',
      },
    },
  },
)

const icons = {
  success: { Icon: CheckCircle2, tone: 'text-success' },
  error: { Icon: XCircle, tone: 'text-danger' },
  warning: { Icon: AlertTriangle, tone: 'text-warning' },
  info: { Icon: Info, tone: 'text-info' },
} as const

function ToastView({ item }: { item: ToastItem }) {
  const dismiss = useToastStore((s) => s.dismiss)
  const { Icon, tone } = icons[item.variant]

  useEffect(() => {
    if (item.duration <= 0) return
    const timer = window.setTimeout(() => dismiss(item.id), item.duration)
    return () => window.clearTimeout(timer)
  }, [item.id, item.duration, dismiss])

  return (
    <li className={toastVariants({ variant: item.variant })}>
      <Icon className={cn('mt-0.5 size-5 shrink-0', tone)} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-fg">{item.title}</p>
        {item.description ? <p className="mt-0.5 text-sm text-fg-muted">{item.description}</p> : null}
      </div>
      <button
        type="button"
        aria-label="Đóng thông báo"
        onClick={() => dismiss(item.id)}
        className="rounded-sm p-0.5 text-fg-muted transition-colors hover:text-fg"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </li>
  )
}

/** Mount once near the app root. Errors announce assertively, others politely. */
export function Toaster() {
  const toasts = useToastStore((s) => s.toasts)
  const errors = toasts.filter((t) => t.variant === 'error')
  const rest = toasts.filter((t) => t.variant !== 'error')
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-end p-4 max-sm:pb-20 sm:p-6">
      <ul aria-live="polite" aria-atomic="false" role="status" className="flex w-full max-w-sm flex-col gap-2">
        {rest.map((t) => (
          <ToastView key={t.id} item={t} />
        ))}
      </ul>
      <ul aria-live="assertive" aria-atomic="false" role="alert" className="mt-2 flex w-full max-w-sm flex-col gap-2">
        {errors.map((t) => (
          <ToastView key={t.id} item={t} />
        ))}
      </ul>
    </div>
  )
}
