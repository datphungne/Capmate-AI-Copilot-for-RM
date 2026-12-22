import { cn } from '@/lib/utils'

/** CapMate wordmark. `mark` shows only the monogram (collapsed sidebar). */
export function Brand({ mark = false, className }: { mark?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-input bg-accent text-accent-fg">
        {/* weekly cash bars with one missing week: the gap CapMate finds */}
        <svg viewBox="0 0 20 20" className="size-5" fill="currentColor">
          <rect x="1.5" y="8" width="4" height="9.5" rx="1.5" />
          <rect x="8" y="14.5" width="4" height="3" rx="1.5" opacity=".55" />
          <rect x="14.5" y="2.5" width="4" height="15" rx="1.5" />
        </svg>
      </span>
      {mark ? <span className="sr-only">CapMate</span> : <span className="text-lg font-bold tracking-tight text-fg">CapMate</span>}
    </span>
  )
}
