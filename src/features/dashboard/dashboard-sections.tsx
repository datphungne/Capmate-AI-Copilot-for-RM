import { ArrowRight, Inbox, SearchX } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button, EmptyState } from '@/components/ui'
import { FactChip, StatusBadge } from '@/components/shared'
import { businessToken } from '@/data/cases'
import type { AuditEntry } from '@/data/audit'
import type { Role } from '@/data/roles'
import { formatDate, formatVnd } from '@/lib/format'
import { CASE_STATE_LABELS, type CaseRecord } from '@/store/caseStore'
import { isConsentActive, useConsentStore } from '@/store/consentStore'
import type { ScanRow } from './dashboard-model'
import { AUDIT_ACTION_LABELS, NEXT_TAB } from './labels'

export function Panel({ title, description, action, children, className, id }: { title: string; description?: string; action?: React.ReactNode; children: React.ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={`overflow-hidden rounded-card border border-border-subtle bg-elevated shadow-[0_1px_2px_rgb(var(--shadow-color)/0.04)] ${className ?? ''}`}>
      <header className="flex items-start justify-between gap-3 border-b border-border-subtle px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight text-fg">{title}</h2>
          {description ? <p className="text-xs text-fg-muted">{description}</p> : null}
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}

/** 0 days left = full bar; 14+ days = nearly empty. Reads as "how close is the wall". */
function runway(days: number | null): number {
  if (days === null) return 0
  return Math.min(1, Math.max(0.04, 1 - days / 14))
}

const METER_TONE = { p1: 'bg-p1', muted: 'bg-border-strong', accent: 'bg-accent' } as const

function Meter({ label, value, tone, fact }: { label: string; value: number; tone: keyof typeof METER_TONE; fact?: React.ReactNode }) {
  return (
    <div>
      <p className={`flex items-center justify-between gap-2 font-mono text-xs tabular-nums ${tone === 'p1' ? 'font-semibold text-p1' : 'text-fg'}`}>
        <span>{label}</span>
        {fact}
      </p>
      <span aria-hidden className="mt-0.5 block h-1.5 overflow-hidden rounded-full bg-surface-sunken">
        <span className={`block h-full rounded-full ${METER_TONE[tone]}`} style={{ width: `${Math.round(value * 100)}%` }} />
      </span>
    </div>
  )
}

function slackText(days: number | null): string {
  if (days === null) return 'Không có hạn'
  if (days < 0) return `Quá hạn ${-days} ngày`
  if (days === 0) return 'Hôm nay'
  return `Còn ${days} ngày`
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
  const maxNeed = Math.max(1, ...list.map((r) => r.need))
  const consents = useConsentStore((st) => st.byCase)
  const queueTarget = role === 'credit' ? '/app/pipeline' : '/app/queue?priority=P1&sort=slack'
  return (
    <Panel
      title="Việc cần làm hôm nay"
      description="Sắp theo số ngày còn lại đến hạn trả · thanh trên: độ gấp, thanh dưới: số vốn cần"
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
          <EmptyState icon={SearchX} title="Chưa có hồ sơ cần xử lý gấp" description="Không có hồ sơ ưu tiên nào đang mở trong lần quét 06:00." actionLabel="Mở hàng đợi" onAction={() => navigate(queueTarget)} />
        </div>
      ) : (
        <ul className="divide-y divide-border-subtle">
          {list.map((r) => {
            const state = records[r.id]?.state ?? 'DETECTED'
            const next = NEXT_TAB[state]
            const shared = isConsentActive(consents[r.id])
            return (
              <li key={r.id} className="grid grid-cols-1 items-center gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-surface-sunken/60 sm:grid-cols-[minmax(0,1fr)_9rem_auto]">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <Link to={`/app/cases/${r.id}`} className="rounded-badge font-mono text-sm font-semibold text-fg hover:text-accent">
                      {r.token}
                    </Link>
                    <span className="font-mono text-xs text-fg-subtle tabular-nums">{r.id}</span>
                    {r.priority ? <StatusBadge kind="priority" value={r.priority} compact /> : null}
                  </p>
                  <p className="mt-1 truncate text-xs text-fg-muted">
                    {r.industry} · {shared ? CASE_STATE_LABELS[state] : 'Chưa chia sẻ dữ liệu'}
                  </p>
                </div>
                {!shared ? (
                  <p className="text-xs text-fg-muted">Mời khách bật chia sẻ để xem dòng tiền</p>
                ) : (
                <div className="space-y-1.5">
                  <Meter label={slackText(r.slackDays)} value={runway(r.slackDays)} tone={r.slackDays !== null && r.slackDays <= 7 ? 'p1' : 'muted'} />
                  <Meter
                    label={formatVnd(r.need, { compact: true })}
                    value={r.need / maxNeed}
                    tone="accent"
                    fact={<FactChip fact={{ id: `agg.need.${r.id}`, value: r.need, unit: 'VND', label: `Nhu cầu vốn N của ${r.token}`, source: 'Tier A', formula: 'N = max(0, S − min B(k))' }}>ƒ</FactChip>}
                  />
                </div>
                )}
                <Button asChild variant={shared && state === 'PENDING_RM_REVIEW' ? 'accent' : 'outline'} size="sm" className="justify-self-start sm:justify-self-end">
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
      title={credit ? 'Gói hồ sơ chờ thẩm định' : 'Tư vấn chờ gửi khách'}
      description={credit ? 'Bản nháp đã qua RM, chờ bạn đọc và xuất gói sơ bộ' : 'Đọc lại bản nháp, chỉnh lời rồi gửi cho khách'}
    >
      {pending.length === 0 ? (
        <div className="p-4">
          <EmptyState icon={Inbox} title="Không có hồ sơ chờ" description="Khi một bản tư vấn sẵn sàng, nó sẽ xuất hiện ở đây." actionLabel="Mở pipeline" onAction={() => navigate('/app/pipeline')} />
        </div>
      ) : (
        <ul className="divide-y divide-border-subtle">
          {pending.map((c) => (
            <li key={c.caseId} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-mono text-sm font-semibold">{tokens[c.caseId] ?? businessToken(c.caseId)}</p>
                <p className="truncate text-xs text-fg-muted">
                  <span className="font-mono tabular-nums">{c.caseId}</span> · {c.edited ? 'RM đã chỉnh bản nháp' : CASE_STATE_LABELS[c.state]}
                </p>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link to={`/app/cases/${c.caseId}?tab=${tab}`}>{credit ? 'Mở gói' : 'Xem & gửi'}</Link>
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
  return detail.replace(STATE_CODE, (code) => `“${CASE_STATE_LABELS[code as keyof typeof CASE_STATE_LABELS]}”`)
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
      <ol className="grid gap-px bg-border-subtle md:grid-cols-2 xl:grid-cols-3">
        {last.map((e) => (
          <li key={e.seq} className="bg-elevated px-4 py-3">
            <p className="flex items-center justify-between gap-2 text-xs text-fg-subtle">
              <span className="font-semibold text-fg-muted">{AUDIT_ACTION_LABELS[e.action]}</span>
              <time dateTime={e.ts} className="font-mono tabular-nums">
                {formatDate(e.ts)} {e.ts.slice(11, 16)}
              </time>
            </p>
            <p className="mt-0.5 line-clamp-2 text-sm text-fg">
              {e.businessToken ? <span className="mr-1 font-mono text-xs text-fg-muted">{e.businessToken}</span> : null}
              {humanize(e.detail)}
            </p>
          </li>
        ))}
      </ol>
    </Panel>
  )
}
