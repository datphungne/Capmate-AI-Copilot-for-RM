import { businessName } from '@/data/business-names'
import { ArrowRight, Inbox, SearchX, Lock } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button, EmptyState } from '@/components/ui'
import { FactChip, StatusBadge } from '@/components/shared'
import type { AuditEntry } from '@/data/audit'
import type { Role } from '@/data/roles'
import { formatDate, formatVnd } from '@/lib/format'
import { CASE_STATE_LABELS, type CaseRecord } from '@/store/caseStore'
import { isConsentActive, useConsentStore } from '@/store/consentStore'
import type { ScanRow } from './dashboard-model'
import { AUDIT_ACTION_LABELS, NEXT_TAB } from './labels'

export function Panel({ title, description, action, children, className, id }: { title: string; description?: string; action?: React.ReactNode; children: React.ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={`overflow-hidden rounded-card border border-border-subtle bg-elevated shadow-card ${className ?? ''}`}>
      <header className="flex items-start justify-between gap-3 px-5 pb-3 pt-4">
        <div className="min-w-0">
          <h2 className="text-lg font-bold tracking-tight text-fg">{title}</h2>
          {description ? <p className="mt-0.5 text-sm text-fg-muted">{description}</p> : null}
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}

/** Countdown block: the one number an RM scans for first. */
function Countdown({ days }: { days: number | null }) {
  const tone = days === null ? 'bg-surface-sunken text-fg-subtle' : days <= 2 ? 'bg-p1 text-white dark:text-black' : days <= 7 ? 'bg-p1-soft text-p1' : 'bg-surface-sunken text-fg'
  const label = days === null ? 'Chưa xem được hạn trả' : days < 0 ? `Quá hạn ${-days} ngày` : days === 0 ? 'Đến hạn hôm nay' : `Còn ${days} ngày`
  return (
    <div role="img" aria-label={label} className={`grid size-14 shrink-0 place-content-center rounded-xl text-center ${tone}`}>
      <span className="grid place-items-center text-xl font-bold leading-none tabular-nums">{days === null ? <Lock aria-hidden className="size-5" /> : Math.abs(days)}</span>
      {days === null ? null : <span className="mt-1 text-2xs font-medium leading-none">{days < 0 ? 'ngày trễ' : 'ngày'}</span>}
    </div>
  )
}

interface UrgentProps {
  rows: readonly ScanRow[]
  records: Readonly<Record<string, CaseRecord>>
  role: Role
}

export function UrgentList({ rows, records, role }: UrgentProps) {
  const navigate = useNavigate()
  const list = useMemo(
    () =>
      rows
        .filter((r) => r.priority !== null && r.need > 0)
        .filter((r) => {
          const st = records[r.id]?.state
          return st !== 'CLOSED' && st !== 'RELEASED' && st !== 'REVOKED'
        })
        .sort((a, b) => (a.slackDays ?? Infinity) - (b.slackDays ?? Infinity) || (a.priority ?? 'P3').localeCompare(b.priority ?? 'P3') || b.need - a.need)
        .slice(0, 5),
    [rows, records],
  )
  const consents = useConsentStore((st) => st.byCase)
  const queueTarget = role === 'credit' ? '/app/pipeline' : '/app/queue?priority=P1&sort=slack'
  return (
    <Panel
      title="Việc cần làm hôm nay"
      description="Khách có hạn trả gần nhất ở trên cùng"
      action={
        <Button asChild variant="ghost" size="sm">
          <Link to={queueTarget}>
            Xem tất cả <ArrowRight aria-hidden />
          </Link>
        </Button>
      }
    >
      {list.length === 0 ? (
        <div className="p-4">
          <EmptyState icon={SearchX} title="Chưa có hồ sơ cần xử lý gấp" description="Không có hồ sơ ưu tiên nào đang mở trong lần quét 06:00." actionLabel="Mở danh sách ưu tiên" onAction={() => navigate(queueTarget)} />
        </div>
      ) : (
        <ul className="divide-y divide-border-subtle">
          {list.map((r) => {
            const state = records[r.id]?.state ?? 'DETECTED'
            const next = NEXT_TAB[state]
            const shared = isConsentActive(consents[r.id])
            return (
              <li key={r.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3 px-5 py-3.5 transition-colors hover:bg-surface-sunken/60 sm:grid-cols-[auto_minmax(0,1fr)_9rem_9.5rem]">
                <Countdown days={shared ? r.slackDays : null} />
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <Link to={`/app/cases/${r.id}`} className="rounded-badge text-base font-semibold text-fg hover:text-accent">
                      {businessName(r.id)}
                    </Link>
                    {r.priority ? <StatusBadge kind="priority" value={r.priority} compact /> : null}
                  </p>
                  <p className="mt-0.5 truncate text-sm text-fg-muted">{r.industry}</p>
                </div>
                {!shared ? (
                  <p className="col-start-2 text-sm text-fg-muted sm:col-start-auto">Chưa chia sẻ dữ liệu</p>
                ) : (
                  <div className="col-start-2 sm:col-start-auto">
                    <p className="flex items-center gap-1.5 whitespace-nowrap text-base font-bold tabular-nums text-fg">
                      {formatVnd(r.need, { compact: true })}
                      <FactChip fact={{ id: `agg.need.${r.id}`, value: r.need, unit: 'VND', label: `Số vốn cần của ${businessName(r.id)}`, source: 'Tier A', formula: 'N = max(0, S − min B(k))' }}>ƒ</FactChip>
                    </p>
                    <p className="text-xs text-fg-muted">số vốn cần</p>
                  </div>
                )}
                <Button asChild variant={shared && state === 'PENDING_RM_REVIEW' ? 'accent' : 'outline'} size="sm" className="col-start-2 justify-self-start sm:col-start-auto sm:w-full">
                  <Link to={shared ? `/app/cases/${r.id}?tab=${next.tab}` : `/app/cases/${r.id}`}>
                    {shared ? next.label : 'Mời chia sẻ'}
                    <ArrowRight aria-hidden />
                  </Link>
                </Button>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}

export function PendingList({ records, role, tokens }: { records: Readonly<Record<string, CaseRecord>>; role: Role; tokens: Readonly<Record<string, string>> }) {
  const navigate = useNavigate()
  const pending = Object.values(records).filter((c) => c.state === 'PENDING_RM_REVIEW')
  const credit = role === 'credit'
  const tab = credit ? 'recommend' : 'approval'
  return (
    <Panel
      title={credit ? 'Gói hồ sơ chờ xét duyệt' : 'Tư vấn chờ gửi khách'}
      description={credit ? 'Bản nháp đã qua RM, chờ bạn đọc và xuất gói sơ bộ' : 'Đọc lại, chỉnh lời rồi gửi'}
    >
      {pending.length === 0 ? (
        <div className="p-4">
          <EmptyState icon={Inbox} title="Không có hồ sơ chờ" description="Khi một bản tư vấn sẵn sàng, nó sẽ xuất hiện ở đây." actionLabel="Xem tiến độ" onAction={() => navigate('/app/pipeline')} />
        </div>
      ) : (
        <ul className="divide-y divide-border-subtle">
          {pending.map((c) => (
            <li key={c.caseId} className="flex items-center gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{tokens[c.caseId] ?? businessName(c.caseId)}</p>
                <p className="truncate text-xs text-fg-muted">
                  <span className="font-figure tabular-nums">{c.caseId}</span> · {c.edited ? 'RM đã chỉnh bản nháp' : CASE_STATE_LABELS[c.state]}
                </p>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link to={`/app/cases/${c.caseId}?tab=${tab}`}>{credit ? 'Mở gói' : 'Xem và gửi'}</Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

const STATE_CODE = new RegExp(`\\b(${Object.keys(CASE_STATE_LABELS).join('|')})\\b`, 'g')

/** Audit details carry raw lifecycle codes; show the Vietnamese labels instead. */
function humanize(detail: string): string {
  return detail.replace(STATE_CODE, (code) => CASE_STATE_LABELS[code as keyof typeof CASE_STATE_LABELS])
}

export function RecentActivity({ entries, limit = 8 }: { entries: readonly AuditEntry[]; limit?: number }) {
  const last = entries.slice(-limit).reverse()
  return (
    <Panel
      title="Hoạt động gần đây"
      action={
        <Button asChild variant="ghost" size="sm">
          <Link to="/app/audit">Nhật ký</Link>
        </Button>
      }
    >
      <ol className="grid gap-px border-t border-border-subtle bg-border-subtle md:grid-cols-2 xl:grid-cols-3">
        {last.map((e) => (
          <li key={e.seq} className="bg-elevated px-4 py-3">
            <p className="flex items-center justify-between gap-2 text-xs text-fg-subtle">
              <span className="font-semibold text-fg-muted">{AUDIT_ACTION_LABELS[e.action]}</span>
              <time dateTime={e.ts} className="font-figure tabular-nums">
                {formatDate(e.ts)} {e.ts.slice(11, 16)}
              </time>
            </p>
            <p className="mt-0.5 line-clamp-2 text-sm text-fg">
              {e.businessToken ? <span className="mr-1 text-xs font-semibold text-fg-muted">{e.caseId ? businessName(e.caseId, e.businessToken) : e.businessToken}</span> : null}
              {e.action === 'STATE_CHANGE' ? humanize(e.detail) : null}
            </p>
          </li>
        ))}
      </ol>
    </Panel>
  )
}
