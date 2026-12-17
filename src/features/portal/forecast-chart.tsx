import { useMemo } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatVnd } from '@/lib/format'

interface ForecastChartProps {
  baseline: readonly number[]
  simulated?: readonly number[] | undefined
  summary: string
}

interface Point {
  week: number
  base: number
  sim: number | null
}

/** Read-only 27-point cash balance line (B[0]..B[26]). The simulated line is dashed. */
export function ForecastChart({ baseline, simulated, summary }: ForecastChartProps) {
  const data = useMemo<Point[]>(
    () => baseline.map((b, week) => ({ week, base: b, sim: simulated ? (simulated[week] ?? null) : null })),
    [baseline, simulated],
  )
  return (
    <figure className="space-y-2">
      <div className="h-60 w-full sm:h-72" role="img" aria-label={summary}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--color-border-subtle)" vertical={false} />
            <XAxis
              dataKey="week"
              tick={{ fill: 'var(--color-fg-muted)', fontSize: 12 }}
              tickLine={false}
              axisLine={{ stroke: 'var(--color-border)' }}
              interval={4}
              tickFormatter={(w: number) => `T${w}`}
            />
            <YAxis
              width={64}
              tick={{ fill: 'var(--color-fg-muted)', fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) => formatVnd(v, { compact: true, symbol: false })}
            />
            <ReferenceLine y={0} stroke="var(--color-danger)" strokeDasharray="4 4" />
            <Tooltip
              contentStyle={{
                background: 'var(--color-surface-raised)',
                border: '1px solid var(--color-border)',
                borderRadius: 8,
                color: 'var(--color-fg)',
              }}
              labelFormatter={(w) => (Number(w) === 0 ? 'Hiện tại' : `Cuối tuần ${String(w)}`)}
              formatter={(v, name) => [formatVnd(Number(v)), name === 'sim' ? 'Mô phỏng' : 'Dự báo']}
            />
            <Line type="monotone" dataKey="base" stroke="var(--color-secondary)" strokeWidth={2.5} dot={false} isAnimationActive={false} name="base" />
            {simulated ? (
              <Line type="monotone" dataKey="sim" stroke="var(--color-accent)" strokeWidth={2.5} strokeDasharray="6 4" dot={false} isAnimationActive={false} name="sim" />
            ) : null}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-fg-muted">
        <span>Đường liền: dự báo 26 tuần. Đường đứt: Mô phỏng. Đường đỏ: mức 0 ₫.</span>
      </figcaption>
    </figure>
  )
}
