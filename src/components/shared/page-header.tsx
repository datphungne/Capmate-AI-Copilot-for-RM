import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface PageHeaderProps {
  /** short context line above the title, e.g. the date or section */
  eyebrow?: ReactNode
  title: ReactNode
  /** one sentence that says what the page is for */
  description?: ReactNode
  /** keep to one primary action; others should be outline or ghost */
  actions?: ReactNode
  className?: string
}

export function PageHeader({ eyebrow, title, description, actions, className }: PageHeaderProps) {
  return (
    <header className={cn('flex flex-col gap-4 pb-8 sm:flex-row sm:items-center sm:justify-between', className)}>
      <div className="min-w-0 space-y-1">
        {eyebrow ? <div className="text-sm font-medium text-fg-subtle">{eyebrow}</div> : null}
        <h1 className="text-2xl font-semibold leading-tight tracking-tight text-fg sm:text-[28px] sm:leading-9">{title}</h1>
        {description ? <p className="max-w-2xl text-[15px] leading-6 text-fg-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  )
}
