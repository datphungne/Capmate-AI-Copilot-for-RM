import { ArrowRight, Inbox, SearchX } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from 'recharts'
import { Button, EmptyState } from '@/components/ui'
import { FactChip, StatusBadge } from '@/components/shared'
import { businessToken } from '@/data/cases'
import type { AuditEntry } from '@/data/audit'
import type { Role } from '@/data/roles'
import { weekLabel } from '@/engine/dates'
import { formatDate, formatVnd } from '@/lib/format'
import { CASE_STATE_LABELS, type CaseRecord } from '@/store/caseStore'
import type { ScanRow } from './dashboard-model'
import { AUDIT_ACTION_LABELS, NEXT_TAB } from './labels'

export function Panel({ title, description, action, children, className }: { title: string; description?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-card border border-border-subtle bg-elevated ${className ?? ''}`}>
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
        .slice(0, 6),
    [rows, records],
  )
  const queueTarget = role === 'credit' ? '/app/pipeline' : '/app/queue'
  return (
    <Panel
      title="Cần xử lý ngay"
      description="Sắp theo số ngày còn lại đến mốc thiếu tiền"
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
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="flex flex-wrap items-center gap-2">
                    <Link to={`/app/cases/${r.id}`} className="rounded-badge font-mono text-sm font-semibold text-fg hover:text-accent">
                      {r.token}
                    </Link>
                    <span className="font-mono text-xs text-fg-subtle tabular-nums">{r.id}</span>
                    {r.priority ? <StatusBadge kind="priority" value={r.priority} compact /> : null}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted">
                    <span className={`font-mono tabular-nums ${r.slackDays !== null && r.slackDays <= 7 ? 'font-semibold text-p1' : ''}`}>{slackText(r.slackDays)}</span>
                    <span aria-hidden>·</span>
                    <span className="font-mono tabular-nums">{formatVnd(r.need, { compact: true })}</span>
                    <FactChip
                      fact={{ id: `agg.need.${r.id}`, value: r.need, unit: 'VND', label: `Nhu cầu vốn N của ${r.token}`, source: 'Tier A', formula: 'N = max(0, S − min B(k))' }}
                    />
                  </p>
                </div>
                <StatusBadge kind="state" value={state} />
                <Button asChild variant="outline" size="sm">
                  <Link to={`/app/cases/${r.id}?tab=${next.tab}`}>
                    {next.label}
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
      title={credit ? 'Gói hồ sơ chờ thẩm định' : 'Chờ ký duyệt'}
      description={credit ? 'Bản nháp đã qua RM, chờ bạn đọc và xuất gói sơ bộ' : 'Bản nháp cần RM xác nhận cờ rủi ro trước khi gửi khách'}
    >
      {pending.length === 0 ? (
        <div className="p-4">
          <EmptyState icon={Inbox} title="Không có hồ sơ chờ" description="Khi một hồ sơ sang bước rà soát, nó sẽ xuất hiện ở đây." actionLabel="Mở pipeline" onAction={() => navigate('/app/pipeline')} />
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
                <Link to={`/app/cases/${c.caseId}?tab=${tab}`}>{credit ? 'Mở gói' : 'Rà soát'}</Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

export function NeedByWeek({ rows }: { rows: readonly ScanRow[] }) {
  const data = useMemo(() => {
    const counts = new Array<number>(26).fill(0)
    for (const r of rows) {
      if (r.need > 0 && r.firstNegWeek !== null && r.firstNegWeek >= 1 && r.firstNegWeek <= 26) counts[r.firstNegWeek - 1] = (counts[r.firstNegWeek - 1] ?? 0) + 1
    }
    return counts.map((n, i) => ({ week: i + 1, label: `T${i + 1}`, range: weekLabel(i + 1), n }))
  }, [rows])
  const total = data.reduce((s, d) => s + d.n, 0)
  const next4 = data.slice(0, 4).reduce((s, d) => s + d.n, 0)
  const peak = data.reduce((m, d) => (d.n > m.n ? d : m), data[0] ?? { week: 1, label: 'T1', range: '', n: 0 })
  const summary = `${total} hồ sơ có tuần âm đầu tiên trong 26 tuần tới. ${next4} hồ sơ rơi vào 4 tuần đầu. Tuần đông nhất là tuần ${peak.week} (${peak.range}) với ${peak.n} hồ sơ.`
  return (
    <Panel
      title="Nhu cầu vốn theo tuần"
      description="Số hồ sơ có tuần âm đầu tiên ở từng tuần, toàn danh mục"
      action={
        <FactChip
          fact={{ id: 'agg.first_neg_week', value: total, unit: 'count', label: 'Hồ sơ có tuần âm đầu tiên', source: 'Tier A', formula: 'đếm theo firstNegWeek của dự báo 26 tuần' }}
        />
      }
    >
      <div className="p-4">
        <p className="mb-3 text-sm text-fg-muted">{summary}</p>
        <div role="img" aria-label={summary} className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -16 }}>
              <CartesianGrid vertical={false} stroke="var(--border-subtle)" />
              <XAxis dataKey="week" tickLine={false} axisLine={false} interval={1} tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
              <ChartTooltip
                cursor={{ fill: 'var(--bg-sunken)' }}
                contentStyle={{ background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)', borderRadius: 8, fontSize: 12, color: 'var(--text-primary)' }}
                labelFormatter={(w) => `Tuần ${String(w)}`}
                formatter={(v) => [`${String(v)} hồ sơ`, 'Tuần âm đầu tiên']}
              />
              <Bar dataKey="n" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                {data.map((d) => (
                  <Cell key={d.week} fill={d.week <= 4 ? 'var(--accent)' : 'var(--border-strong)'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-xs text-fg-subtle">Cột đậm là 4 tuần đầu, cần RM xem sớm nhất. Trục ngang là số tuần kể từ ngày snapshot.</p>
      </div>
    </Panel>
  )
}

export function RecentActivity({ entries }: { entries: readonly AuditEntry[] }) {
  const last = entries.slice(-8).reverse()
  return (
    <Panel
      title="Hoạt động gần đây"
      action={
        <Button asChild variant="ghost" size="sm">
          <Link to="/app/audit">Nhật ký</Link>
        </Button>
      }
    >
      <ol className="divide-y divide-border-subtle">
        {last.map((e) => (
          <li key={e.seq} className="px-4 py-2.5">
            <p className="flex items-center justify-between gap-2 text-xs text-fg-subtle">
              <span className="font-semibold text-fg-muted">{AUDIT_ACTION_LABELS[e.action]}</span>
              <time dateTime={e.ts} className="font-mono tabular-nums">
                {formatDate(e.ts)} {e.ts.slice(11, 16)}
              </time>
            </p>
            <p className="mt-0.5 line-clamp-2 text-sm text-fg">
              {e.businessToken ? <span className="mr-1 font-mono text-xs text-fg-muted">{e.businessToken}</span> : null}
              {e.detail}
            </p>
          </li>
        ))}
      </ol>
    </Panel>
  )
}
