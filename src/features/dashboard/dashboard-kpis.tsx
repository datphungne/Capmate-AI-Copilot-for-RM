import { ArrowUpRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { FactChip } from '@/components/shared'
import type { Fact, PriorityCode } from '@/engine/types'
import { cn } from '@/lib/utils'

export function aggFact(id: string, label: string, value: number, formula: string, unit: Fact['unit'] = 'count'): Fact {
  return { id: `agg.${id}`, value, unit, label, source: 'Tier A', formula }
}

export const PRIORITY_COLOR: Readonly<Record<PriorityCode, string>> = { P1: 'var(--p1)', P2: 'var(--p2)', P3: 'var(--p3)' }
export const PRIORITY_NAME: Readonly<Record<PriorityCode, string>> = { P1: 'P1 · Khẩn', P2: 'P2 · Theo dõi', P3: 'P3 · Thấp' }

interface TileProps {
  label: string
  value: ReactNode
  unit?: string
  fact?: Fact
  /** drill-down target; the whole tile becomes a link */
  to?: string
  tone?: 'default' | 'alert'
  children?: ReactNode
  footnote?: ReactNode
}

/** KPI tile: one hero number, one micro-visual that explains it, one drill-down. */
export function KpiTile({ label, value, unit, fact, to, tone = 'default', children, footnote }: TileProps) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold text-fg-muted">{label}</p>
        {to ? <ArrowUpRight aria-hidden className="size-4 text-fg-subtle transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-accent" /> : null}
      </div>
      <p className={cn('mt-1.5 font-mono text-[2rem] font-semibold leading-none tracking-tight tabular-nums', tone === 'alert' ? 'text-p1' : 'text-fg')}>
        {value}
        {unit ? <span className="ml-1.5 font-sans text-sm font-medium tracking-normal text-fg-muted">{unit}</span> : null}
      </p>
      {children ? <div className="mt-3">{children}</div> : null}
      {footnote ? <p className="mt-2 pr-7 text-xs text-fg-muted">{footnote}</p> : null}
    </>
  )
  const frame = 'relative flex h-full flex-col rounded-card border bg-surface-raised p-4'
  return (
    <div className="relative h-full">
      {to ? (
        <Link
          to={to}
          className={cn(
            frame,
            'group border-border-subtle transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            tone === 'alert' && 'border-p1-line',
          )}
        >
          {body}
        </Link>
      ) : (
        <div className={cn(frame, 'border-border-subtle')}>{body}</div>
      )}
      {fact ? (
        <span className="absolute bottom-3 right-3">
          <FactChip fact={fact}>ƒ</FactChip>
        </span>
      ) : null}
    </div>
  )
}
