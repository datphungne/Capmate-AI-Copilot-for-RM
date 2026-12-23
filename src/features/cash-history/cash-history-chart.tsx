import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { COST_LABEL, monthLabel, type CashHistory, type MonthPoint } from '@/engine/cashHistory'
import { formatVnd } from '@/lib/format'
import { plainMoney } from '@/features/portal/portal-data'

const shortMonth = (month: string): string => `T${Number(month.slice(5))}`

function Tip({ active, payload }: { active?: boolean; payload?: readonly { payload?: MonthPoint }[] }) {
  const p = payload?.[0]?.payload
  if (!active || !p) return null
  return (
    <div className="rounded-md border border-border bg-surface-raised px-3 py-2 text-sm shadow-lg">
      <p className="font-semibold">Tháng {monthLabel(p.month)}</p>
      <dl className="mt-1 grid grid-cols-[auto_auto] gap-x-4 tabular-nums">
        <dt>Tiền vào</dt>
        <dd className="text-right">{formatVnd(p.in)}</dd>
        <dt>Tiền ra</dt>
        <dd className="text-right">{formatVnd(p.out)}</dd>
        <dt>Còn cuối tháng</dt>
        <dd className="text-right font-semibold">{formatVnd(p.balance)}</dd>
      </dl>
    </div>
  )
}

/** One sentence about the latest full month: the first thing an adviser and an owner both need. */
export function historySummary(h: CashHistory): string {
  const last = h.months.at(-1)
  if (!last) return ''
  const gap = last.in - last.out
  const verb = gap < 0 ? `chi nhiều hơn thu ${plainMoney(-gap)}` : `thu nhiều hơn chi ${plainMoney(gap)}`
  return `Tháng ${monthLabel(last.month)}: thu ${plainMoney(last.in)}, chi ${plainMoney(last.out)}, tức là ${verb}. Tài khoản hiện còn ${plainMoney(h.current)}.`
}

export function CashHistoryChart({ history }: { history: CashHistory }) {
  return (
    <figure className="space-y-3">
      <div className="h-64 w-full sm:h-72" role="img" aria-label={`Tiền vào, tiền ra và số dư 12 tháng qua. ${historySummary(history)}`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={[...history.months]} margin={{ top: 8, right: 8, bottom: 4, left: 0 }} barGap={2} barCategoryGap="22%">
            <CartesianGrid vertical={false} stroke="var(--border-subtle)" />
            <XAxis dataKey="month" tickFormatter={shortMonth} interval="equidistantPreserveStart" tick={{ fill: 'var(--text-muted)', fontSize: 12 }} tickLine={false} axisLine={{ stroke: 'var(--border-subtle)' }} />
            <YAxis width={58} tickCount={5} tick={{ fill: 'var(--text-muted)', fontSize: 12 }} tickLine={false} axisLine={false} tickFormatter={(v: number) => formatVnd(v, { compact: true, symbol: false })} />
            <ReferenceLine y={0} stroke="var(--border-default)" />
            <Tooltip content={<Tip />} cursor={{ fill: 'var(--bg-sunken)' }} />
            <Bar dataKey="in" fill="var(--accent)" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
            <Bar dataKey="out" fill="var(--info)" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
            <Line dataKey="balance" type="linear" stroke="var(--text-primary)" strokeWidth={2} dot={{ r: 3, fill: 'var(--bg-surface)', strokeWidth: 2 }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-fg-muted">
        <span className="inline-flex items-center gap-2"><span aria-hidden className="size-3 rounded-sm bg-accent" />Tiền vào</span>
        <span className="inline-flex items-center gap-2"><span aria-hidden className="size-3 rounded-sm bg-info" />Tiền ra</span>
        <span className="inline-flex items-center gap-2"><span aria-hidden className="h-0.5 w-5 rounded-full bg-fg" />Còn cuối tháng</span>
      </figcaption>
      <details className="rounded-lg border border-border-subtle">
        <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring">Xem số từng tháng</summary>
        <div className="overflow-x-auto border-t border-border-subtle" role="region" aria-label="Số liệu từng tháng" tabIndex={0}>
          <table className="w-full text-sm tabular-nums">
            <thead className="bg-surface-sunken text-left text-fg-muted">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">Tháng</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Tiền vào</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Tiền ra</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Còn cuối tháng</th>
              </tr>
            </thead>
            <tbody>
              {history.months.map((m) => (
                <tr key={m.month} className="border-t border-border-subtle">
                  <th scope="row" className="px-3 py-2 text-left font-medium">{monthLabel(m.month)}</th>
                  <td className="whitespace-nowrap px-3 py-2 text-right">{formatVnd(m.in)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">{formatVnd(m.out)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-semibold">{formatVnd(m.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}

const shareLabel = (share: number): string => (share > 0 && share < 0.01 ? 'dưới 1%' : `${Math.round(share * 100)}%`)

/** Where the money went over the 12 months, as plain bars with the share written out. */
export function CostBreakdown({ history }: { history: CashHistory }) {
  return (
    <ul className="space-y-2.5" aria-label="Tiền đã chi vào đâu trong 12 tháng">
      {history.costs.map((c) => (
        <li key={c.group} className="space-y-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <span>{COST_LABEL[c.group]}</span>
            <span className="tabular-nums text-fg-muted">
              <strong className="text-fg">{shareLabel(c.share)}</strong> · {plainMoney(c.total)}
            </span>
          </div>
          <div aria-hidden className="h-2 overflow-hidden rounded-full bg-surface-sunken">
            <div className="h-full rounded-full bg-info" style={{ width: `${c.share * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}
