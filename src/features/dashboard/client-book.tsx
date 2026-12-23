import { businessName } from '@/data/business-names'
import { ArrowRight, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { StatusBadge } from '@/components/shared'
import { Button } from '@/components/ui'
import { CashTracker, CashTrackerLegend } from '@/components/viz/cash-tracker'
import type { Sme } from '@/data/types'
import { SmeAvatar } from '@/components/viz/sme-avatar'
import { formatVnd } from '@/lib/format'
import { cn } from '@/lib/utils'
import { CASE_STATE_LABELS, type CaseRecord } from '@/store/caseStore'
import { isConsentRevoked, useConsentStore } from '@/store/consentStore'
import type { ScanRow } from './dashboard-model'
import { Panel } from './dashboard-sections'
import { NEXT_TAB } from './labels'

/** Rows shown before the RM asks for the rest. */
const PREVIEW_ROWS = 8

type BookFilter = 'all' | 'P1' | 'P2' | 'guard' | 'none'

const FILTERS: readonly { id: BookFilter; label: string; test: (r: ScanRow) => boolean }[] = [
  { id: 'all', label: 'Tất cả', test: () => true },
  { id: 'P1', label: 'Gấp', test: (r) => r.priority === 'P1' },
  { id: 'P2', label: 'Cần sớm', test: (r) => r.priority === 'P2' && !r.doNotBorrow },
  { id: 'guard', label: 'Tư vấn không cần vay', test: (r) => r.route === 'NON_CREDIT_ONLY' || r.doNotBorrow },
  { id: 'none', label: 'Chưa cần vay', test: (r) => r.need <= 0 || r.priority === null },
]

function urgency(r: ScanRow): number {
  const p = r.priority === 'P1' ? 0 : r.priority === 'P2' ? 1 : r.priority === 'P3' ? 2 : 3
  return p * 1000 + (r.slackDays ?? 999)
}

function DeadlinePill({ days }: { days: number | null }) {
  if (days === null) return <span className="text-xs text-fg-subtle">Không có hạn</span>
  const tone = days <= 7 ? 'border-p1-line bg-p1-soft text-p1' : days <= 14 ? 'border-warning-line bg-warning-soft text-warning' : 'border-border-subtle bg-surface-sunken text-fg-muted'
  return <span className={cn('inline-flex h-6 items-center rounded-full border px-2 font-figure text-xs font-semibold tabular-nums', tone)}>{days <= 0 ? 'Đến hạn' : `${days} ngày`}</span>
}

function guardLabel(r: ScanRow): string | null {
  if (r.doNotBorrow) return 'Không nên vay'
  if (r.route === 'NON_CREDIT_ONLY') return 'Tư vấn không vay'
  if (r.hkd) return 'Hộ kinh doanh'
  return null
}

/** Clients without active consent: who they are and an invitation, nothing derived from their data (H1). */
function WaitingClients({ clients }: { clients: readonly Sme[] }) {
  const consents = useConsentStore((s) => s.byCase)
  if (clients.length === 0) return null
  return (
    <section aria-labelledby="waiting-h" className="border-t border-border-subtle" data-testid="waiting-clients">
      <h3 id="waiting-h" className="bg-surface-sunken/60 px-5 py-2 text-xs font-semibold text-fg-muted">
        Chờ khách chia sẻ dữ liệu
      </h3>
      <ul className="divide-y divide-border-subtle">
        {clients.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
            <SmeAvatar industry={s.ic} hkd={s.hkd === 1} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-fg">{businessName(s.id)}</p>
              <p className="truncate text-xs text-fg-muted">
                {s.in} · {isConsentRevoked(consents[s.id]) ? 'Đã tạm tắt chia sẻ' : 'Chưa chia sẻ dữ liệu'}
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to={`/app/cases/${s.id}`}>
                Mời chia sẻ <ArrowRight aria-hidden />
              </Link>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}

interface ClientBookProps {
  rows: readonly ScanRow[]
  waiting: readonly Sme[]
  records: Readonly<Record<string, CaseRecord>>
}

/** The RM's own clients: one row each, cash health for 26 weeks at a glance, next step one click away. */
export function ClientBook({ rows, waiting, records }: ClientBookProps) {
  const [filter, setFilter] = useState<BookFilter>('all')
  const [expanded, setExpanded] = useState(false)
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.id, rows.filter(f.test).length])) as Record<BookFilter, number>, [rows])
  const list = useMemo(() => {
    const test = FILTERS.find((f) => f.id === filter)?.test ?? (() => true)
    return rows.filter(test).sort((a, b) => urgency(a) - urgency(b))
  }, [rows, filter])

  const visible = expanded ? list : list.slice(0, PREVIEW_ROWS)

  return (
    <Panel title="Khách hàng của tôi" description="Mỗi ô màu là một tuần trong 26 tuần tới. Khách gấp nhất ở trên cùng." className="scroll-mt-24" id="danh-muc">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle px-5 pb-4">
        <div role="tablist" aria-label="Lọc danh mục" className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              role="tab"
              type="button"
              aria-selected={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors duration-150',
                filter === f.id ? 'border-fg bg-fg text-canvas' : 'border-border-subtle bg-surface-raised text-fg-muted hover:border-border-strong hover:text-fg',
              )}
            >
              {f.label}
              <span className={cn('font-figure tabular-nums', filter === f.id ? 'text-canvas/70' : 'text-fg-subtle')}>{counts[f.id]}</span>
            </button>
          ))}
        </div>
        <CashTrackerLegend />
      </div>
      <div className="hidden grid-cols-[minmax(0,15rem)_minmax(0,1fr)_8rem_5.5rem_8.5rem] gap-4 border-b border-border-subtle bg-surface-sunken/60 px-5 py-2 text-xs font-semibold text-fg-muted lg:grid">
        <span>Khách hàng</span>
        <span>Dòng tiền 26 tuần</span>
        <span className="text-right">Cần vốn</span>
        <span className="text-center">Hạn trả</span>
        <span className="text-right">Bước tiếp</span>
      </div>
      {list.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-fg-muted">Không có khách nào trong nhóm này.</p>
      ) : (
        <ul className="divide-y divide-border-subtle">
          {visible.map((r) => {
            const state = records[r.id]?.state
            const next = NEXT_TAB[state ?? 'DETECTED']
            const guard = guardLabel(r)
            return (
              <li key={r.id} className="group grid grid-cols-1 items-center gap-x-4 gap-y-3 px-5 py-3.5 transition-colors hover:bg-surface-sunken/50 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_8rem_5.5rem_8.5rem]">
                <div className="flex min-w-0 items-center gap-3">
                  <SmeAvatar industry={r.industryCode} hkd={r.hkd} />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5">
                      <Link to={`/app/cases/${r.id}`} className="text-sm font-semibold text-fg hover:text-accent">
                        {businessName(r.id)}
                      </Link>
                      {r.priority ? <StatusBadge kind="priority" value={r.priority} compact /> : null}
                    </p>
                    <p className="truncate text-xs text-fg-muted" title={r.industry}>
                      {r.industry}
                      {guard ? <span className="ml-1.5 rounded-badge bg-surface-sunken px-1 py-px text-2xs font-medium text-fg-muted">{guard}</span> : null}
                    </p>
                  </div>
                </div>
                <div className="min-w-0">
                  <CashTracker balances={r.balances} buffer={r.buffer} size="sm" />
                  {r.tip ? (
                    <p className="mt-1 flex items-center gap-1 truncate text-2xs font-medium text-accent" title={r.tip}>
                      <Sparkles aria-hidden className="size-3 shrink-0" />
                      Gợi ý: {r.tip}
                    </p>
                  ) : (
                    <p className="mt-1 text-2xs text-fg-subtle">
                      {r.firstNegWeek ? `Thiếu tiền từ tuần ${r.firstNegWeek} · cần thêm tối đa ${formatVnd(-r.minB, { compact: true })}` : 'Đủ tiền trong 26 tuần'}
                    </p>
                  )}
                </div>
                <p className="whitespace-nowrap font-figure text-sm font-semibold tabular-nums text-fg lg:text-right">
                  <span className="mr-2 text-xs font-normal text-fg-muted lg:hidden">Cần vốn</span>
                  {r.need > 0 ? formatVnd(r.need, { compact: true }) : '—'}
                </p>
                <div className="lg:text-center">
                  <DeadlinePill days={r.slackDays} />
                </div>
                <div className="flex items-center gap-2 lg:justify-end">
                  {state ? <span className="truncate text-2xs text-fg-muted lg:hidden">{CASE_STATE_LABELS[state]}</span> : null}
                  <Link
                    to={`/app/cases/${r.id}${state ? `?tab=${next.tab}` : ''}`}
                    className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-accent transition-colors hover:bg-accent-soft"
                  >
                    {state ? next.label : 'Xem hồ sơ'}
                    <ArrowRight aria-hidden className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {list.length > PREVIEW_ROWS ? (
        <div className="border-t border-border-subtle p-3 text-center">
          <Button variant="ghost" size="sm" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
            {expanded ? 'Thu gọn' : `Xem thêm ${list.length - PREVIEW_ROWS} khách`}
          </Button>
        </div>
      ) : null}
      <WaitingClients clients={waiting} />
    </Panel>
  )
}
