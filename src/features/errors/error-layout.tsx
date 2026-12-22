import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Brand } from '@/features/shell/brand'

interface ErrorLayoutProps {
  icon: LucideIcon
  code: string
  title: string
  description: ReactNode
  actions: ReactNode
  /** render inside the app shell content area instead of a full page */
  embedded?: boolean
}

/** Calm full-page (or in-shell) frame shared by 403, 404 and error views. */
export function ErrorLayout({ icon: Icon, code, title, description, actions, embedded = false }: ErrorLayoutProps) {
  const body = (
    <div className="mx-auto flex w-full max-w-lg flex-col items-start gap-5">
      <span className="flex size-12 items-center justify-center rounded-card border border-border-subtle bg-accent-soft text-accent-soft-fg">
        <Icon aria-hidden className="size-6" />
      </span>
      <div className="space-y-2">
        <p className="font-figure text-xs font-medium tracking-wide text-fg-subtle tabular-nums">{code}</p>
        <h1 className="text-2xl font-semibold leading-tight tracking-tight text-fg sm:text-[28px] sm:leading-9">{title}</h1>
        <p className="text-fg-muted">{description}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </div>
  )
  if (embedded) return <div className="py-10 sm:py-16">{body}</div>
  return (
    <div className="flex min-h-dvh flex-col bg-surface text-fg">
      <header className="px-4 py-5 sm:px-8">
        <Link to="/" aria-label="CapMate, về trang chủ" className="inline-flex rounded-input">
          <Brand />
        </Link>
      </header>
      <main id="main" tabIndex={-1} className="flex flex-1 items-center px-4 pb-24 outline-none sm:px-8">
        {body}
      </main>
    </div>
  )
}
