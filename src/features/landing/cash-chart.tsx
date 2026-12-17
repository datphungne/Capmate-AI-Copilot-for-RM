import { useId } from 'react'
import type { Forecast } from '@/engine'
import { vndShort } from '@/engine/text'
import { cn } from '@/lib/utils'

interface CashChartProps {
  forecast: Forecast
  /** token shown in the accessible label */
  label: string
  compact?: boolean
  className?: string
}

const W = 480

/** Plain-words legend for CashChart. Rendered as HTML so it wraps on narrow screens. */
export function ChartLegend({ className }: { className?: string }) {
  return (
    <ul className={cn('flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted', className)} aria-label="Chú giải biểu đồ">
      <li className="flex items-center gap-1.5">
        <span className="h-0.5 w-4 rounded-full bg-accent" aria-hidden />
        Số dư dự kiến
      </li>
      <li className="flex items-center gap-1.5">
        <span className="w-4 border-t-2 border-dashed border-warning" aria-hidden />
        Mức an toàn
      </li>
      <li className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-full border-2 border-danger bg-surface-raised" aria-hidden />
        Điểm thấp nhất
      </li>
    </ul>
  )
}

/** 26-week projected balance: lowest point marked, safety level dashed, negative balance tinted. */
export function CashChart({ forecast, label, compact = false, className }: CashChartProps) {
  const uid = useId().replace(/:/g, '')
  const H = compact ? 112 : 196
  const padX = 10
  const padT = compact ? 12 : 22
  const padB = compact ? 6 : 22
  const { B, S, minB, minWeek } = forecast
  const hi = Math.max(...B, S)
  // headroom under the lowest point so its label never sits on the line or the week ticks
  const floor = Math.min(...B, 0)
  const lo = compact ? floor : floor - (hi - floor) * 0.22
  const span = hi - lo || 1
  const x = (k: number) => padX + (k * (W - padX * 2)) / 26
  const y = (v: number) => padT + ((hi - v) / span) * (H - padT - padB)
  const y0 = y(0)
  const line = B.map((v, k) => `${k === 0 ? 'M' : 'L'}${x(k).toFixed(1)} ${y(v).toFixed(1)}`).join(' ')
  const area = `${line} L${x(26).toFixed(1)} ${y0.toFixed(1)} L${x(0).toFixed(1)} ${y0.toFixed(1)} Z`
  const ticks = compact ? [] : [0, 4, 8, 12, 16, 20, 24, 26]
  const tx = x(minWeek)
  const anchor = minWeek > 20 ? 'end' : minWeek < 6 ? 'start' : 'middle'
  const labelX = anchor === 'end' ? tx - 6 : anchor === 'start' ? tx + 6 : tx

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Số dư dự kiến 26 tuần của ${label}: thấp nhất ${vndShort(minB)} ở tuần ${minWeek}, mức an toàn ${vndShort(S)}`}
      className={cn('block h-auto w-full overflow-visible', className)}
    >
      <defs>
        <clipPath id={`${uid}-up`}>
          <rect x="0" y="0" width={W} height={Math.max(0, y0)} />
        </clipPath>
        <clipPath id={`${uid}-dn`}>
          <rect x="0" y={y0} width={W} height={Math.max(0, H - y0)} />
        </clipPath>
      </defs>
      <path d={area} clipPath={`url(#${uid}-up)`} className="fill-accent/15" />
      <path d={area} clipPath={`url(#${uid}-dn)`} className="fill-danger/25" />
      <line x1={padX} x2={W - padX} y1={y0} y2={y0} className="stroke-border-strong" strokeWidth="1" />
      <line x1={padX} x2={W - padX} y1={y(S)} y2={y(S)} className="stroke-warning" strokeWidth="1.25" strokeDasharray="4 4" />
      {!compact && (
        <text x={W - padX} y={y(S) - 5} textAnchor="end" className="fill-warning text-[13px] font-semibold" stroke="var(--bg-elevated)" strokeWidth="4" paintOrder="stroke">
          An toàn {vndShort(S)}
        </text>
      )}
      <path d={line} fill="none" className="stroke-accent" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={tx} cy={y(minB)} r="4.5" className="fill-elevated stroke-danger" strokeWidth="2" />
      {!compact && (
        <text
          x={labelX}
          y={y(minB) + 18}
          textAnchor={anchor}
          className="fill-danger text-[13px] font-semibold"
          stroke="var(--bg-elevated)"
          strokeWidth="4"
          paintOrder="stroke"
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          Thấp nhất: {vndShort(minB)}
        </text>
      )}
      {ticks.map((k) => (
        <text key={k} x={x(k)} y={H - 5} textAnchor="middle" className="fill-fg-subtle text-[12px]" style={{ fontVariantNumeric: 'tabular-nums' }}>
          {k === 0 ? 'Nay' : `T${k}`}
        </text>
      ))}
    </svg>
  )
}
