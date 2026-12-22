import type { ReactNode } from 'react'
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface StatDelta {
  /** formatted text, e.g. "+12%" or "−3 hồ sơ" */
  text: string
  direction: 'up' | 'down' | 'flat'
  /** whether this direction is good news; drives tone (never decoration) */
  sentiment?: 'good' | 'bad' | 'neutral'
}

export interface StatMetricProps {
  label: string
  value: ReactNode
  /** small unit after the value, e.g. "hồ sơ" */
  unit?: string
  delta?: StatDelta
  hint?: ReactNode
  /** slot for a <FactChip /> that opens the provenance of the value */
  fact?: ReactNode
  className?: string
}

const SENTIMENT: Record<NonNullable<StatDelta['sentiment']>, string> = {
  good: 'text-success',
  bad: 'text-danger',
  neutral: 'text-fg-muted',
}

export function StatMetric({ label, value, unit, delta, hint, fact, className }: StatMetricProps) {
  const Arrow = delta?.direction === 'up' ? ArrowUpRight : delta?.direction === 'down' ? ArrowDownRight : Minus
  return (
    <div className={cn('rounded-card border border-border-subtle bg-surface-raised p-4', className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-fg-muted">{label}</p>
        {fact}
      </div>
      <p className="mt-2 font-figure text-3xl font-semibold tracking-tight text-fg tabular-nums">
        {value}
        {unit ? <span className="ml-1 text-sm font-medium text-fg-muted">{unit}</span> : null}
      </p>
      {delta || hint ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          {delta ? (
            <span className={cn('inline-flex items-center gap-0.5 font-figure font-medium tabular-nums', SENTIMENT[delta.sentiment ?? 'neutral'])}>
              <Arrow aria-hidden className="size-3.5" />
              {delta.text}
            </span>
          ) : null}
          {hint ? <span className="text-fg-muted">{hint}</span> : null}
        </div>
      ) : null}
    </div>
  )
}
