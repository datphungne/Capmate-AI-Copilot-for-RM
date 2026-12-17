import { ShieldAlert } from 'lucide-react'
import { ADVISORY_NOTICE_TEXT } from '@/engine/wording'
import { cn } from '@/lib/utils'

/** Mandatory advisory notice. Shown on every advisory or AI-drafted view. */
export function AdvisoryNotice({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <p
      role="note"
      className={cn(
        'flex items-start gap-2 rounded-input border border-warning/30 bg-warning-soft text-warning',
        compact ? 'px-2 py-1 text-xs' : 'px-3 py-2 text-sm',
        className,
      )}
    >
      <ShieldAlert aria-hidden className={cn('shrink-0', compact ? 'mt-px size-3.5' : 'mt-0.5 size-4')} />
      <span>
        <strong className="font-semibold">{ADVISORY_NOTICE_TEXT}.</strong>{' '}
        {!compact && 'Thẩm định tín dụng của VPBank giữ quyền quyết định độc lập.'}
      </span>
    </p>
  )
}
