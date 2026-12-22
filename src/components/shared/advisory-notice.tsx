import { ShieldAlert } from 'lucide-react'
import { ADVISORY_NOTICE_TEXT } from '@/engine/wording'
import { cn } from '@/lib/utils'

/** Mandatory advisory notice. Shown on every advisory or AI-drafted view. */
export function AdvisoryNotice({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <p
      role="note"
      className={cn(
        'flex items-start gap-2 rounded-input bg-warning-soft text-warning',
        compact ? 'px-3 py-1.5 text-xs' : 'px-3 py-2 text-sm',
        className,
      )}
    >
      <ShieldAlert aria-hidden className={cn('shrink-0', compact ? 'mt-px size-3.5' : 'mt-0.5 size-4')} />
      <span>
        {compact ? 'Nội dung mang tính tư vấn, không phải quyết định tín dụng. ' : 'Nội dung mang tính tư vấn. Bộ phận tín dụng của VPBank xét duyệt độc lập. '}
        <span lang="en">{ADVISORY_NOTICE_TEXT}.</span>
      </span>
    </p>
  )
}
