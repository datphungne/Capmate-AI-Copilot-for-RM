import { weekLabel } from '@/engine/dates'
import { formatVnd } from '@/lib/format'
import { cn } from '@/lib/utils'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/** Week health against the buffer S: below zero, under the safety buffer, or safe. */
export type WeekHealth = 'deficit' | 'buffer' | 'safe'

export function weekHealth(b: number, buffer: number): WeekHealth {
  if (b < 0) return 'deficit'
  if (b < buffer) return 'buffer'
  return 'safe'
}

const HEALTH_CLASS: Readonly<Record<WeekHealth, string>> = {
  deficit: 'bg-danger',
  buffer: 'bg-warning/70',
  safe: 'bg-accent/80',
}

export const HEALTH_LABEL: Readonly<Record<WeekHealth, string>> = {
  deficit: 'Thiếu tiền',
  buffer: 'Dưới mức an toàn',
  safe: 'An toàn',
}

interface CashTrackerProps {
  /** B[0..26]; B[0] is opening cash and is not drawn */
  balances: readonly number[]
  buffer: number
  /** show a tooltip per week (heavier; use on detail screens) */
  interactive?: boolean
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

const HEIGHT = { sm: 'h-3', md: 'h-6', lg: 'h-9' } as const

function summarise(weeks: readonly WeekHealth[]): string {
  const deficit = weeks.filter((w) => w === 'deficit').length
  const buffer = weeks.filter((w) => w === 'buffer').length
  const first = weeks.findIndex((w) => w === 'deficit')
  const head = deficit === 0 ? 'Không có tuần thiếu tiền' : `${deficit} tuần thiếu tiền, bắt đầu tuần ${first + 1}`
  return `${head}; ${buffer} tuần dưới mức an toàn trong 26 tuần.`
}

/**
 * 26 blocks, one per forecast week, coloured by cash health.
 * Pattern adapted from Tremor's Tracker (tremorlabs/tremor, Apache-2.0).
 */
export function CashTracker({ balances, buffer, interactive = false, size = 'md', className }: CashTrackerProps) {
  const weeks = balances.slice(1, 27)
  const health = weeks.map((b) => weekHealth(b, buffer))
  return (
    <div role="img" aria-label={summarise(health)} className={cn('flex w-full items-stretch gap-[2px]', HEIGHT[size], className)}>
      {weeks.map((b, i) => {
        const block = <span className={cn('block h-full flex-1 first:rounded-l-[4px] last:rounded-r-[4px]', HEALTH_CLASS[health[i] ?? 'safe'], interactive && 'transition-opacity hover:opacity-60')} />
        if (!interactive) return <span key={i} className="flex flex-1">{block}</span>
        return (
          <Tooltip key={i} delayDuration={0}>
            <TooltipTrigger asChild>
              <span className="flex flex-1 cursor-default" tabIndex={-1}>
                {block}
              </span>
            </TooltipTrigger>
            <TooltipContent side="top">
              <span className="block font-semibold">
                Tuần {i + 1} · {weekLabel(i + 1)}
              </span>
              <span className="block font-figure tabular-nums">{formatVnd(b, { compact: true })}</span>
              <span className="block opacity-80">{HEALTH_LABEL[health[i] ?? 'safe']}</span>
            </TooltipContent>
          </Tooltip>
        )
      })}
    </div>
  )
}

export function CashTrackerLegend({ className }: { className?: string }) {
  return (
    <ul className={cn('flex flex-wrap gap-x-4 gap-y-1 text-2xs text-fg-muted', className)}>
      {(Object.keys(HEALTH_LABEL) as WeekHealth[]).map((h) => (
        <li key={h} className="inline-flex items-center gap-1.5">
          <span aria-hidden className={cn('size-2.5 rounded-[3px]', HEALTH_CLASS[h])} />
          {HEALTH_LABEL[h]}
        </li>
      ))}
    </ul>
  )
}
