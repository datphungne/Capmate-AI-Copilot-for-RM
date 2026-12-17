import type { ReactNode } from 'react'
import { Label } from '@/components/ui'
import { cn } from '@/lib/utils'

export function SettingsSection({ title, description, children, className, tone = 'default' }: { title: string; description?: ReactNode; children: ReactNode; className?: string; tone?: 'default' | 'danger' }) {
  return (
    <section className={cn('rounded-card border bg-elevated', tone === 'danger' ? 'border-danger/50' : 'border-border-subtle', className)}>
      <header className="border-b border-border-subtle px-5 py-4">
        <h2 className={cn('text-base font-semibold tracking-tight', tone === 'danger' ? 'text-danger' : 'text-fg')}>{title}</h2>
        {description ? <p className="mt-0.5 text-sm text-fg-muted">{description}</p> : null}
      </header>
      <div className="px-5 py-4">{children}</div>
    </section>
  )
}

export function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: ReactNode; error?: string | null; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-fg-muted">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

/** Row with a label on the left and a control on the right. */
export function SettingRow({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-sm font-medium text-fg">{title}</p>
        {description ? <p className="text-xs text-fg-muted">{description}</p> : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}
