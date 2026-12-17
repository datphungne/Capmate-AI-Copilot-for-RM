import { Ban, HandCoins, LifeBuoy } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Link } from 'react-router'
import { CASE_STATE_LABELS, LIFECYCLE_ORDER, type CaseRecord, type CaseState } from '@/store/caseStore'
import { Panel } from './dashboard-sections'
import type { PortfolioStats } from './dashboard-stats'

const nf = new Intl.NumberFormat('vi-VN')
const pct = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 0 })

interface RouteRow {
  key: string
  label: string
  hint: string
  count: number
  color: string
  icon: LucideIcon
  to?: string
}

function RowFrame({ to, children }: { to?: string; children: React.ReactNode }) {
  const cls = 'group -mx-2 flex items-center gap-3 rounded-md px-2 py-2'
  return to ? (
    <Link to={to} className={`${cls} transition-colors hover:bg-surface-sunken`}>
      {children}
    </Link>
  ) : (
    <div className={cls}>{children}</div>
  )
}

/** How the queue splits between credit advice, non-credit help and the hard do-not-borrow lock. */
export function RouteMixPanel({ stats }: { stats: PortfolioStats }) {
  const { advisory, nonCredit, doNotBorrow } = stats.routes
  const total = Math.max(1, advisory + nonCredit + doNotBorrow)
  const rows: RouteRow[] = [
    { key: 'adv', label: 'Tư vấn thu xếp vốn', hint: 'So sánh phương án, cần RM chốt', count: advisory, color: 'var(--accent)', icon: HandCoins, to: '/app/queue?sort=slack' },
    { key: 'nc', label: 'Tư vấn không cần vay', hint: 'Đang có nợ cần xử lý, hỗ trợ dòng tiền trước', count: nonCredit, color: 'var(--info)', icon: LifeBuoy, to: '/app/queue?noncredit=1' },
    { key: 'dnb', label: 'Chưa nên vay lúc này', hint: 'Chi phí cao hơn lãi, tư vấn cải thiện', count: doNotBorrow, color: 'var(--warning)', icon: Ban },
  ]
  const label = rows.map((r) => `${r.label} ${r.count}`).join(', ')
  return (
    <Panel title="Hướng xử lý của hàng đợi" description={`${nf.format(stats.active.length)} hồ sơ cần vốn hôm nay`}>
      <div className="space-y-4 p-4">
        <div role="img" aria-label={label} className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full">
          {rows.map((r) => (
            <span key={r.key} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${Math.max((r.count / total) * 100, r.count > 0 ? 1.5 : 0)}%`, background: r.color }} />
          ))}
        </div>
        <ul className="space-y-1">
          {rows.map((r) => (
            <li key={r.key}>
              <RowFrame to={r.to}>
                <span className="grid size-8 shrink-0 place-items-center rounded-md" style={{ background: `color-mix(in oklab, ${r.color} 12%, transparent)`, color: r.color }}>
                  <r.icon aria-hidden className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-fg group-hover:text-accent">{r.label}</span>
                  <span className="block truncate text-xs text-fg-muted">{r.hint}</span>
                </span>
                <span className="text-right">
                  <span className="block font-mono text-sm font-semibold tabular-nums text-fg">{nf.format(r.count)}</span>
                  <span className="block font-mono text-2xs tabular-nums text-fg-muted">{pct.format(r.count / total)}</span>
                </span>
              </RowFrame>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  )
}

/** Tracked cases per lifecycle stage, as a stepped bar list that reads left-to-right like the process. */
export function LifecyclePanel({ records }: { records: Readonly<Record<string, CaseRecord>> }) {
  const counts = new Map<CaseState, number>()
  for (const r of Object.values(records)) counts.set(r.state, (counts.get(r.state) ?? 0) + 1)
  const max = Math.max(1, ...LIFECYCLE_ORDER.map((s) => counts.get(s) ?? 0))
  const tracked = Object.keys(records).length
  return (
    <Panel
      title="Hồ sơ đang ở bước nào"
      description={`${nf.format(tracked)} hồ sơ trong pipeline`}
      action={
        <Link to="/app/pipeline" className="shrink-0 text-xs font-medium text-accent hover:underline">
          Mở pipeline
        </Link>
      }
    >
      <ol className="p-4">
        {LIFECYCLE_ORDER.map((s, idx) => {
          const n = counts.get(s) ?? 0
          const review = s === 'PENDING_RM_REVIEW'
          return (
            <li key={s} className="grid grid-cols-[1.25rem_minmax(0,1fr)_5rem_1.5rem] items-center gap-2 py-1 text-xs">
              <span className="font-mono text-fg-subtle tabular-nums">{idx + 1}</span>
              <span className={`truncate ${n === 0 ? 'text-fg-subtle' : 'font-medium text-fg'}`}>{CASE_STATE_LABELS[s]}</span>
              <span aria-hidden className="h-2 overflow-hidden rounded-full bg-surface-sunken">
                <span className="block h-full rounded-full" style={{ width: `${(n / max) * 100}%`, background: review ? 'var(--warning)' : 'var(--accent)' }} />
              </span>
              <span className={`text-right font-mono font-semibold tabular-nums ${n === 0 ? 'text-fg-subtle' : review ? 'text-warning' : 'text-fg'}`}>{n}</span>
            </li>
          )
        })}
      </ol>
    </Panel>
  )
}
