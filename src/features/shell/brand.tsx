import { cn } from '@/lib/utils'

/** CapMate wordmark. `mark` shows only the monogram (collapsed sidebar). */
export function Brand({ mark = false, className }: { mark?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-input bg-accent font-bold text-accent-fg">
        C
      </span>
      {mark ? <span className="sr-only">CapMate</span> : <span className="text-lg font-bold tracking-tight text-fg">CapMate</span>}
    </span>
  )
}
