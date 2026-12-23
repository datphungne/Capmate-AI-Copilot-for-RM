import { businessName } from '@/data/business-names'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { CartesianGrid, ReferenceArea, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from 'recharts'
import { fmtDate } from '@/engine/dates'
import type { PriorityCode } from '@/engine/types'
import { formatVnd } from '@/lib/format'
import { cn } from '@/lib/utils'
import { P3_HINT, statusMeta } from '@/components/shared/status-badge'
import { PRIORITY_COLOR, PRIORITY_NAME } from './dashboard-kpis'
import { Panel } from './dashboard-sections'
import { PRIORITIES, RUNWAY_MAX_DAYS, runwayPoints } from './dashboard-stats'
import type { ScanRow } from './dashboard-model'

interface Dot {
  id: string
  token: string
  priority: PriorityCode
  route: ScanRow['route']
  slack: number
  /** slack with a small deterministic offset so same-day cases do not stack into one dot */
  x: number
  /** need, billion VND */
  y: number
  need: number
  criticalDate: string
}

function jitter(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
  return ((Math.abs(h) % 1000) / 1000 - 0.5) * 0.6
}

interface TipProps {
  active?: boolean
  payload?: readonly { payload?: Dot }[]
}

function RunwayTip({ active, payload }: TipProps) {
  const d = payload?.[0]?.payload
  if (!active || !d) return null
  return (
    <div className="min-w-48 rounded-md border border-border-subtle bg-surface-raised px-3 py-2 text-xs shadow-lg">
      <p className="flex items-center gap-2">
        <span className="text-sm font-semibold text-fg">{businessName(d.id)}</span>
        <span className="font-mono text-fg-muted">{d.id}</span>
      </p>
      <p className="mt-1 inline-flex items-center gap-1.5 text-fg-muted">
        <span aria-hidden className="size-2 rounded-full" style={{ background: PRIORITY_COLOR[d.priority] }} />
        {statusMeta({ kind: 'priority', value: d.priority, route: d.route }).label}
      </p>
      <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-fg">
        <dt className="text-fg-muted">Cần vốn</dt>
        <dd className="text-right font-figure tabular-nums">{formatVnd(d.need, { compact: true })}</dd>
        <dt className="text-fg-muted">Hạn trả</dt>
        <dd className="text-right font-figure tabular-nums">
          {fmtDate(d.criticalDate)} · còn {d.slack} ngày
        </dd>
      </dl>
      <p className="mt-1.5 text-2xs text-fg-subtle">Bấm để mở hồ sơ</p>
    </div>
  )
}

function dotId(d: unknown): string | null {
  if (!d || typeof d !== 'object') return null
  const rec = d as { id?: unknown; payload?: { id?: unknown } }
  if (typeof rec.id === 'string') return rec.id
  return typeof rec.payload?.id === 'string' ? rec.payload.id : null
}

/** Days-left × amount map of every case with a dated deadline: where the pressure sits, at a glance. */
export function RunwayMap({ active }: { active: readonly ScanRow[] }) {
  const navigate = useNavigate()
  const [shown, setShown] = useState<ReadonlySet<PriorityCode>>(new Set(PRIORITIES))
  const { points, undated } = useMemo(() => runwayPoints(active), [active])
  const series = useMemo(
    () =>
      PRIORITIES.map((p) => ({
        p,
        dots: points.filter((d) => d.priority === p).map<Dot>((d) => ({ ...d, x: d.slack + jitter(d.id), y: d.need / 1e9 })),
      })),
    [points],
  )
  const urgent = points.filter((d) => d.slack <= 7)
  const urgentNeed = urgent.reduce((s, d) => s + d.need, 0)
  const summary = `${points.length} hồ sơ có hạn trả trong ${RUNWAY_MAX_DAYS} ngày. ${urgent.length} hồ sơ nằm trong vùng khẩn 7 ngày, cần tổng ${formatVnd(urgentNeed, { compact: true })}.`

  function toggle(p: PriorityCode) {
    setShown((cur) => {
      const next = new Set(cur)
      if (next.has(p) && next.size > 1) next.delete(p)
      else next.add(p)
      return next
    })
  }

  return (
    <Panel
      title="Ai sắp đến hạn trả tiền?"
      description="Mỗi chấm là một khách. Bên trái là gấp nhất, phía trên là cần nhiều vốn nhất"
      action={
        <Link to="/app/queue?sort=slack" className="shrink-0 text-xs font-medium text-accent hover:underline">
          Xem dạng bảng
        </Link>
      }
    >
      <div className="space-y-3 px-5 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="Lọc theo mức ưu tiên" className="flex flex-wrap gap-1.5">
            {series.map(({ p, dots }) => {
              const on = shown.has(p)
              return (
                <button
                  key={p}
                  type="button"
                  aria-pressed={on}
                  title={p === 'P3' ? P3_HINT : undefined}
                  onClick={() => toggle(p)}
                  className={cn(
                    'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors duration-150',
                    on ? 'border-border-strong bg-surface-raised text-fg' : 'border-border-subtle bg-surface-sunken text-fg-subtle line-through',
                  )}
                >
                  <span aria-hidden className="size-2.5 rounded-full" style={{ background: PRIORITY_COLOR[p], opacity: on ? 1 : 0.35 }} />
                  {PRIORITY_NAME[p]}
                  <span className="font-figure tabular-nums text-fg-muted">{dots.length}</span>
                </button>
              )
            })}
          </div>
          <p className="text-xs text-fg-muted">
            Đến hạn trong 7 ngày: <strong className="font-figure text-p1 tabular-nums">{urgent.length}</strong> hồ sơ ·{' '}
            <strong className="font-figure text-fg tabular-nums">{formatVnd(urgentNeed, { compact: true })}</strong>
          </p>
        </div>
        <p className="text-xs text-fg-subtle">{PRIORITY_NAME.P3}: {P3_HINT.charAt(0).toLowerCase() + P3_HINT.slice(1)}.</p>
        <div role="img" aria-label={summary} className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 8, right: 12, bottom: 18, left: 0 }}>
              <CartesianGrid stroke="var(--border-subtle)" vertical={false} />
              <ReferenceArea x1={-0.5} x2={7.5} fill="var(--p1)" fillOpacity={0.06} stroke="none" ifOverflow="hidden" />
              <XAxis
                type="number"
                dataKey="x"
                domain={[-0.5, RUNWAY_MAX_DAYS]}
                ticks={[0, 7, 14, 21, 28]}
                tickFormatter={(v: number) => `${v} ngày`}
                tickLine={false}
                axisLine={{ stroke: 'var(--border-default)' }}
                tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                label={{ value: 'Số ngày còn lại đến hạn trả', position: 'insideBottom', offset: -12, fill: 'var(--text-muted)', fontSize: 11 }}
              />
              <YAxis
                type="number"
                dataKey="y"
                width={52}
                tickFormatter={(v: number) => `${v} tỷ`}
                tickLine={false}
                axisLine={false}
                tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
              />
              <ZAxis range={[150, 150]} />
              <Tooltip content={<RunwayTip />} cursor={{ stroke: 'var(--border-strong)', strokeDasharray: '3 3' }} isAnimationActive={false} />
              {series
                .filter(({ p }) => shown.has(p))
                .reverse()
                .map(({ p, dots }) => (
                  <Scatter
                    key={p}
                    name={PRIORITY_NAME[p]}
                    data={dots}
                    fill={PRIORITY_COLOR[p]}
                    fillOpacity={0.72}
                    stroke="var(--bg-elevated)"
                    strokeWidth={1}
                    isAnimationActive={false}
                    className="cursor-pointer"
                    onClick={(d: unknown) => {
                      const id = dotId(d)
                      if (id) navigate(`/app/cases/${id}`)
                    }}
                  />
                ))}
            </ScatterChart>
          </ResponsiveContainer>
        </div>
        <p className="text-xs text-fg-subtle">
          Vùng đỏ nhạt: hạn trả trong 7 ngày. {undated > 0 ? `${undated} hồ sơ chưa có hạn trả cụ thể nên không có trên biểu đồ.` : ''}
        </p>
      </div>
    </Panel>
  )
}
