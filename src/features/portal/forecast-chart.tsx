import { useMemo } from 'react'
import { Area, ComposedChart, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ASOF, weekEnd } from '@/engine/dates'
import { formatVnd } from '@/lib/format'
import { formatDayMonth, plainMoney } from './portal-data'

interface ForecastChartProps {
  baseline: readonly number[]
  simulated?: readonly number[] | undefined
  /** safety level in VND (dashed line) */
  safeLevel: number
  summary: string
}

interface Point {
  week: number
  date: string
  base: number
  sim: number | null
  pos: number
  neg: number
}

const TICK_WEEKS: readonly number[] = [0, 5, 10, 15, 20, 25]

function dateOfWeek(week: number): string {
  return week === 0 ? ASOF : weekEnd(week)
}

interface LabelProps {
  viewBox?: { x?: number; y?: number }
  text: string
  week: number
  below: boolean
}

function LowestLabel({ viewBox, text, week, below }: LabelProps) {
  const x = viewBox?.x ?? 0
  const y = viewBox?.y ?? 0
  const anchor = week <= 6 ? 'start' : week >= 20 ? 'end' : 'middle'
  const dx = anchor === 'start' ? -4 : anchor === 'end' ? 4 : 0
  return (
    <text x={x + dx} y={below ? y + 22 : y - 12} textAnchor={anchor} fontSize={12} fontWeight={600} fill="var(--text-primary)">
      {text}
    </text>
  )
}

/** Simple 26-week balance chart: one line, a dashed safety level, the lowest point, and a shaded "short of cash" zone. */
export function ForecastChart({ baseline, simulated, safeLevel, summary }: ForecastChartProps) {
  const data = useMemo<Point[]>(
    () =>
      baseline.map((b, week) => ({
        week,
        date: dateOfWeek(week),
        base: b,
        sim: simulated ? (simulated[week] ?? null) : null,
        pos: Math.max(b, 0),
        neg: Math.min(b, 0),
      })),
    [baseline, simulated],
  )

  const shown = simulated ?? baseline
  const low = useMemo(() => {
    let week = 0
    let value = Number.POSITIVE_INFINITY
    shown.forEach((v, k) => {
      if (k > 0 && v < value) {
        value = v
        week = k
      }
    })
    return { week, value }
  }, [shown])
  const hasShort = baseline.some((v) => v < 0) || (simulated?.some((v) => v < 0) ?? false)

  return (
    <figure className="space-y-3">
      <div className="h-64 w-full sm:h-80" role="img" aria-label={summary}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 28, right: 12, bottom: 4, left: 0 }}>
            <XAxis
              dataKey="week"
              ticks={[...TICK_WEEKS]}
              tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
              tickLine={false}
              axisLine={{ stroke: 'var(--border-subtle)' }}
              tickFormatter={(w: number) => formatDayMonth(dateOfWeek(w))}
              interval={0}
              padding={{ left: 8, right: 8 }}
            />
            <YAxis
              width={58}
              tickCount={4}
              domain={([lo, hi]: readonly [number, number]) => [lo - (hi - lo) * 0.22, hi + (hi - lo) * 0.04]}
              tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) => formatVnd(v, { compact: true, symbol: false })}
            />
            <ReferenceLine y={0} stroke="var(--border-default)" />
            <ReferenceLine
              y={safeLevel}
              stroke="var(--text-muted)"
              strokeDasharray="5 5"
              ifOverflow="extendDomain"
              label={{ value: 'Mức an toàn', position: 'insideTopRight', fill: 'var(--text-muted)', fontSize: 12 }}
            />
            <Tooltip
              contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-default)', borderRadius: 8, color: 'var(--text-primary)', fontSize: 14 }}
              labelFormatter={(w) => (Number(w) === 0 ? 'Hôm nay' : `Đến ${formatDayMonth(dateOfWeek(Number(w)))}`)}
              formatter={(v, name) => [formatVnd(Number(v)), name === 'sim' ? 'Thử tình huống' : 'Số dư dự kiến']}
              itemSorter={() => 0}
              filterNull
            />
            <Area dataKey="pos" baseValue={0} stroke="none" fill="var(--accent)" fillOpacity={0.1} isAnimationActive={false} legendType="none" tooltipType="none" />
            <Area dataKey="neg" baseValue={0} stroke="none" fill="var(--danger)" fillOpacity={0.22} isAnimationActive={false} legendType="none" tooltipType="none" />
            <Line type="monotone" dataKey="base" name="base" stroke="var(--accent)" strokeWidth={2.5} dot={false} isAnimationActive={false} />
            {simulated ? (
              <Line type="monotone" dataKey="sim" name="sim" stroke="var(--text-secondary)" strokeWidth={2.5} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
            ) : null}
            {low.week > 0 ? (
              <ReferenceDot
                x={low.week}
                y={low.value}
                r={5}
                fill={low.value < 0 ? 'var(--danger)' : 'var(--accent)'}
                stroke="var(--bg-elevated)"
                strokeWidth={2}
                ifOverflow="extendDomain"
                label={<LowestLabel text={`Thấp nhất: ${plainMoney(low.value)}`} week={low.week} below={low.value < 0} />}
              />
            ) : null}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-fg-muted">
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="h-0.5 w-5 rounded-full bg-accent" />
          Số dư dự kiến
        </span>
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="w-5 border-t-2 border-dashed border-fg-muted" />
          Mức an toàn
        </span>
        {hasShort ? (
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="size-3 rounded-sm bg-danger/30" />
            Thiếu tiền
          </span>
        ) : null}
        {simulated ? (
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="w-5 border-t-2 border-dashed border-fg-secondary" />
            Thử tình huống
          </span>
        ) : null}
      </figcaption>
      <p className="sr-only">{summary}</p>
    </figure>
  )
}
