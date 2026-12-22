import { cn } from '@/lib/utils'

interface DeadlineRingProps {
  /** days left to the critical payment date; null = no dated deadline */
  days: number | null
  /** scale of a full ring, in days */
  horizon?: number
  size?: number
  className?: string
  /** light text for use on the dark hero band */
  onDark?: boolean
}

function tone(days: number | null): string {
  if (days === null) return 'var(--border-strong)'
  if (days <= 7) return 'var(--p1)'
  if (days <= 14) return 'var(--warning)'
  return 'var(--accent)'
}

/** Countdown ring: the arc that is left shrinks as the payment date comes closer. */
export function DeadlineRing({ days, horizon = 30, size = 88, className, onDark = false }: DeadlineRingProps) {
  const stroke = Math.max(6, Math.round(size / 11))
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const left = days === null ? 0 : Math.min(1, Math.max(0, days / horizon))
  const label = days === null ? 'Không có hạn trả cụ thể' : days <= 0 ? 'Đã đến hạn trả' : `Còn ${days} ngày đến hạn trả`
  return (
    <div className={cn('relative inline-grid place-items-center', className)} style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={onDark ? 'rgb(255 255 255 / 0.14)' : 'var(--bg-sunken)'} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={tone(days)}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c * left} ${c}`}
          className="transition-[stroke-dasharray] duration-700 ease-out motion-reduce:transition-none"
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-center leading-none">
        <span>
          <span className={cn('block font-figure text-2xl font-semibold tabular-nums', onDark ? 'text-white' : 'text-fg')} style={{ fontSize: size / 3.6 }}>
            {days === null ? '—' : Math.max(0, days)}
          </span>
          {size >= 72 ? <span className={cn('mt-1 block text-[10px] font-medium uppercase tracking-wider', onDark ? 'text-white/70' : 'text-fg-muted')}>ngày</span> : null}
        </span>
      </span>
    </div>
  )
}
