import { useCallback, useMemo, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { ArrowRight, ChevronLeft, ChevronRight, Play, Search, SearchX } from 'lucide-react'
import { AdvisoryNotice, FactChip, PageHeader } from '@/components/shared'
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  toast,
} from '@/components/ui'
import { BlurFade, NumberTicker } from '@/components/ui/magic'
import { CASES, DEMO_CASE_IDS, type DemoCaseId } from '@/data/cases'
import type { Portfolio } from '@/data/types'
import { analyzeCase } from '@/engine/analyze'
import type { Decision, PriorityCode, TriggerCode } from '@/engine/types'
import { usePortfolio } from '@/hooks/usePortfolio'
import { formatBillion, formatDate, formatVnd } from '@/lib/format'
import { cardInteractive, cardVariants } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { newTraceId, useAuditStore } from '@/store/auditStore'
import {
  INITIAL_FILTERS,
  TRIGGER_CODES,
  applyFilters,
  isDefaultFilters,
  runScan,
  type PriorityFilter,
  type QueueFilters,
  type QueueRow,
  type ScanResult,
  type ScopeFilter,
  type SegmentFilter,
  type SortKey,
} from './queue-model'

const PAGE_SIZE = 25

const DECISION_LABEL: Record<Decision, string> = {
  NO_ACTION: 'Theo dõi',
  BUFFER_ONLY: 'Chỉ bổ sung đệm',
  BORROW: 'Có phương án vay',
  NON_CREDIT: 'Đòn bẩy phi tín dụng',
  COMBINED: 'Kết hợp nhiều sản phẩm',
  DO_NOT_BORROW: 'Không đề xuất vay',
  CONDITIONAL: 'Có điều kiện',
  NO_FEASIBLE_PLAN: 'Chưa có phương án khả thi',
  INSUFFICIENT_DATA: 'Thiếu dữ liệu',
}

const SORT_LABEL: Record<SortKey, string> = {
  priority: 'Mức ưu tiên',
  slack: 'Số ngày còn lại (slack)',
  need: 'Nhu cầu vốn N',
  firstNeg: 'Tuần âm đầu tiên',
}

const TRIGGER_HINT: Record<TriggerCode, string> = {
  T01: 'Thiếu hụt thực tế',
  T02: 'Dưới đệm an toàn',
  T03: 'Khoản phải trả đến hạn',
  T04: 'Sự kiện đơn hàng',
  T05: 'Khoá P08',
  T06: 'Xung đột công nợ',
  T07: 'Sự kiện khác',
  T08: 'Thu hồi đồng ý',
}

function PriorityBadge({ priority }: { priority: PriorityCode | null }) {
  if (priority === null) return <Badge variant="neutral">Theo dõi</Badge>
  const variant = priority === 'P1' ? 'p1' : priority === 'P2' ? 'p2' : 'p3'
  return <Badge variant={variant}>{priority}</Badge>
}

function ScopeBadge({ scope }: { scope: 'm' | 'v' }) {
  return <Badge variant={scope === 'v' ? 'secondary' : 'outline'}>{scope === 'v' ? 'VPBank' : 'Thị trường'}</Badge>
}

const slackText = (d: number | null): string => (d === null ? '—' : `${d} ngày`)
const weekText = (w: number | null): string => (w === null ? '—' : `Tuần ${w}`)

function stopRowNav(e: { stopPropagation: () => void }) {
  e.stopPropagation()
}

/* ---------------- KPI strip ---------------- */

interface KpiProps {
  label: string
  children: ReactNode
  hint?: string
  tone?: string
  index: number
}

function Kpi({ label, children, hint, tone, index }: KpiProps) {
  return (
    <BlurFade delay={Math.min(index, 7) * 0.04} className={cn(cardVariants({ variant: 'raised' }), 'flex h-full flex-col gap-1 p-4')}>
      <dt className="text-xs font-medium text-fg-muted">{label}</dt>
      <dd className={cn('font-figure text-2xl font-semibold tabular-nums text-fg', tone)}>{children}</dd>
      {hint ? <dd className="text-2xs text-fg-muted">{hint}</dd> : null}
    </BlurFade>
  )
}

function KpiStrip({ rows }: { rows: readonly QueueRow[] }) {
  const stats = useMemo(() => {
    const count = { P1: 0, P2: 0, P3: 0 }
    let nonCredit = 0
    let need = 0
    for (const r of rows) {
      if (r.priority) count[r.priority] += 1
      if (r.nonCredit) nonCredit += 1
      need += r.need
    }
    return { count, nonCredit, need }
  }, [rows])

  return (
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" aria-label="Chỉ số quét 06:00">
      <Kpi label="Tổng hồ sơ" index={0}>
        <NumberTicker value={rows.length} />
      </Kpi>
      <Kpi label="Ưu tiên P1" tone="text-p1" hint="Khoản phải trả ≤ 7 ngày" index={1}>
        <NumberTicker value={stats.count.P1} />
      </Kpi>
      <Kpi label="Ưu tiên P2" tone="text-p2" index={2}>
        <NumberTicker value={stats.count.P2} />
      </Kpi>
      <Kpi label="Ưu tiên P3" tone="text-p3" index={3}>
        <NumberTicker value={stats.count.P3} />
      </Kpi>
      <Kpi label="NON_CREDIT_ONLY / LOW_PRIORITY" hint="CIC nhóm 3-5 hoặc nợ quá hạn" index={4}>
        <NumberTicker value={stats.nonCredit} />
      </Kpi>
      <Kpi label="Tổng nhu cầu vốn N" hint={formatVnd(stats.need, { compact: true })} index={5}>
        {formatBillion(stats.need)}
      </Kpi>
    </dl>
  )
}

/* ---------------- Demo cases ---------------- */

interface DemoSummary {
  id: DemoCaseId
  token: string
  scope: 'm' | 'v'
  criticalDate: string | null
  slackDays: number | null
  need: number
  decision: Decision
  row: QueueRow | undefined
}

function DemoRow({ data, rows }: { data: Portfolio; rows: readonly QueueRow[] }) {
  const demos = useMemo<DemoSummary[]>(() => {
    const out: DemoSummary[] = []
    for (const id of DEMO_CASE_IDS) {
      const sme = data.smes.find((s) => s.id === id)
      if (!sme) continue
      const a = analyzeCase(sme, { products: data.prods })
      out.push({
        id,
        token: CASES[id].token,
        scope: sme.sc,
        criticalDate: a.forecast.criticalDate,
        slackDays: a.forecast.slackDays,
        need: a.forecast.N,
        decision: a.decision,
        row: rows.find((r) => r.id === id),
      })
    }
    return out
  }, [data, rows])

  return (
    <section aria-labelledby="demo-heading" className="space-y-3">
      <h2 id="demo-heading" className="text-lg font-semibold">
        Hồ sơ demo
      </h2>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {demos.map((d, i) => (
          <li key={d.id}>
            <BlurFade delay={Math.min(i, 7) * 0.04} className="h-full">
              <Link
                to={`/cases/${d.id}`}
                className={cn(cardInteractive, "group flex h-full flex-col gap-3 rounded-xl border border-border bg-surface-raised p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring")}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-semibold">{d.id}</span>
                  <span className="flex items-center gap-1.5">
                    <PriorityBadge priority={d.row?.priority ?? null} />
                    <ScopeBadge scope={d.scope} />
                  </span>
                </div>
                <p className="font-mono text-2xs text-fg-muted">{d.token}</p>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                  <div>
                    <dt className="text-2xs text-fg-muted">Ngày tới hạn</dt>
                    <dd className="font-figure tabular-nums">{d.criticalDate ? formatDate(d.criticalDate) : '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-2xs text-fg-muted">Slack</dt>
                    <dd className="font-figure tabular-nums">
                      {slackText(d.slackDays)}{' '}
                      {d.row?.slackFact ? <FactChip fact={d.row.slackFact} /> : null}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-2xs text-fg-muted">Nhu cầu vốn N</dt>
                    <dd className="font-figure tabular-nums">
                      {formatBillion(d.need, 2)} {d.row ? <FactChip fact={d.row.needFact} /> : null}
                    </dd>
                  </div>
                </dl>
                <div className="mt-auto flex items-center justify-between gap-2 border-t border-border-subtle pt-3 text-sm">
                  <span className="font-medium">{DECISION_LABEL[d.decision]}</span>
                  <ArrowRight aria-hidden className="size-4 text-fg-muted transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            </BlurFade>
          </li>
        ))}
      </ul>
    </section>
  )
}

/* ---------------- Filters ---------------- */

interface FilterBarProps {
  filters: QueueFilters
  onChange: (patch: Partial<QueueFilters>) => void
  onReset: () => void
}

function FilterBar({ filters, onChange, onReset }: FilterBarProps) {
  const toggleTrigger = (code: TriggerCode) => {
    const next = filters.triggers.includes(code) ? filters.triggers.filter((c) => c !== code) : [...filters.triggers, code]
    onChange({ triggers: next })
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface-raised p-4" role="search">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-6">
        <label className="relative block md:col-span-2">
          <span className="sr-only">Tìm theo mã hồ sơ, token hoặc ngành</span>
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-muted" />
          <Input
            value={filters.search}
            onChange={(e) => onChange({ search: e.target.value })}
            placeholder="Mã hồ sơ, BIZ_xxxx hoặc ngành"
            className="pl-9"
          />
        </label>
        <Select value={filters.priority} onValueChange={(v) => onChange({ priority: v as PriorityFilter })}>
          <SelectTrigger aria-label="Lọc theo mức ưu tiên">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Mọi mức ưu tiên</SelectItem>
            <SelectItem value="P1">P1</SelectItem>
            <SelectItem value="P2">P2</SelectItem>
            <SelectItem value="P3">P3</SelectItem>
            <SelectItem value="none">Chỉ theo dõi (N = 0)</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filters.scope} onValueChange={(v) => onChange({ scope: v as ScopeFilter })}>
          <SelectTrigger aria-label="Lọc theo phạm vi sản phẩm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Mọi phạm vi</SelectItem>
            <SelectItem value="m">Thị trường</SelectItem>
            <SelectItem value="v">VPBank</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filters.segment} onValueChange={(v) => onChange({ segment: v as SegmentFilter })}>
          <SelectTrigger aria-label="Lọc theo nhóm khách hàng">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">HKD và SME</SelectItem>
            <SelectItem value="hkd">Hộ kinh doanh (HKD)</SelectItem>
            <SelectItem value="sme">Doanh nghiệp SME</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filters.sort} onValueChange={(v) => onChange({ sort: v as SortKey })}>
          <SelectTrigger aria-label="Sắp xếp">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(SORT_LABEL) as SortKey[]).map((k) => (
              <SelectItem key={k} value={k}>
                Sắp xếp: {SORT_LABEL[k]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div role="group" aria-label="Lọc theo mã trigger" className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-medium text-fg-muted">Trigger</span>
          {TRIGGER_CODES.map((code) => {
            const on = filters.triggers.includes(code)
            return (
              <button
                key={code}
                type="button"
                aria-pressed={on}
                title={TRIGGER_HINT[code]}
                onClick={() => toggleTrigger(code)}
                className={cn(
                  'rounded-sm border px-2 py-1 font-mono text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  on ? 'border-secondary bg-secondary text-secondary-fg' : 'border-border-strong bg-surface-raised text-fg hover:bg-surface-sunken',
                )}
              >
                {code}
              </button>
            )
          })}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={filters.nonCreditOnly} onCheckedChange={(v) => onChange({ nonCreditOnly: v })} />
          Chỉ NON_CREDIT_ONLY
        </label>
        {!isDefaultFilters(filters) ? (
          <Button variant="ghost" size="sm" onClick={onReset} className="ml-auto">
            Xoá bộ lọc
          </Button>
        ) : null}
      </div>
    </div>
  )
}

/* ---------------- List ---------------- */

function TriggerChips({ codes }: { codes: readonly TriggerCode[] }) {
  if (codes.length === 0) return <span className="text-fg-muted">—</span>
  return (
    <span className="flex flex-wrap gap-1">
      {codes.map((c) => (
        <span key={c} title={TRIGGER_HINT[c]} className="rounded-xs bg-surface-sunken px-1.5 py-0.5 font-mono text-2xs">
          {c}
        </span>
      ))}
    </span>
  )
}

function CaseTable({ rows, onOpen }: { rows: readonly QueueRow[]; onOpen: (id: string) => void }) {
  const onKey = (e: KeyboardEvent<HTMLTableRowElement>, id: string) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onOpen(id)
    }
  }
  return (
    <div className="hidden overflow-x-auto rounded-xl border border-border bg-surface-raised md:block">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Hồ sơ</TableHead>
            <TableHead scope="col">Ngành</TableHead>
            <TableHead scope="col">Ưu tiên</TableHead>
            <TableHead scope="col">Phạm vi</TableHead>
            <TableHead scope="col">Trigger</TableHead>
            <TableHead scope="col" className="text-right">Slack</TableHead>
            <TableHead scope="col" className="text-right">N</TableHead>
            <TableHead scope="col">Tuần âm đầu</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow
              key={r.id}
              tabIndex={0}
              onClick={() => onOpen(r.id)}
              onKeyDown={(e) => onKey(e, r.id)}
              aria-label={`Mở hồ sơ ${r.id}`}
              className="cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
            >
              <TableCell>
                <span className="font-mono font-medium">{r.id}</span>
                <span className="block font-mono text-2xs text-fg-muted">{r.token}</span>
              </TableCell>
              <TableCell>
                <span className="block max-w-48 truncate" title={r.industry}>
                  {r.industry}
                </span>
                {r.hkd ? <span className="text-2xs text-fg-muted">HKD</span> : null}
              </TableCell>
              <TableCell>
                <span className="flex flex-wrap items-center gap-1">
                  <PriorityBadge priority={r.priority} />
                  {r.nonCredit ? <Badge variant="warning">NON_CREDIT_ONLY</Badge> : null}
                </span>
              </TableCell>
              <TableCell>
                <ScopeBadge scope={r.scope} />
              </TableCell>
              <TableCell>
                <TriggerChips codes={r.triggers} />
              </TableCell>
              <TableCell numeric>
                {slackText(r.slackDays)}
                {r.slackFact ? (
                  <span className="ml-1" onClick={stopRowNav} onKeyDown={stopRowNav}>
                    <FactChip fact={r.slackFact} />
                  </span>
                ) : null}
              </TableCell>
              <TableCell numeric>
                {formatVnd(r.need, { compact: true })}
                <span className="ml-1" onClick={stopRowNav} onKeyDown={stopRowNav}>
                  <FactChip fact={r.needFact} />
                </span>
              </TableCell>
              <TableCell className="font-figure tabular-nums">{weekText(r.firstNegWeek)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

function CaseCards({ rows, onOpen }: { rows: readonly QueueRow[]; onOpen: (id: string) => void }) {
  return (
    <ul className="space-y-3 md:hidden">
      {rows.map((r) => (
        <li key={r.id}>
          <div
            role="link"
            tabIndex={0}
            aria-label={`Mở hồ sơ ${r.id}`}
            onClick={() => onOpen(r.id)}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget) return
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onOpen(r.id)
              }
            }}
            className="space-y-2 rounded-xl border border-border bg-surface-raised p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-semibold">{r.id}</span>
              <span className="flex items-center gap-1.5">
                <PriorityBadge priority={r.priority} />
                <ScopeBadge scope={r.scope} />
              </span>
            </div>
            <p className="text-xs text-fg-muted">
              <span className="font-mono">{r.token}</span> · {r.industry}
              {r.hkd ? ' · HKD' : ''}
            </p>
            <dl className="grid grid-cols-3 gap-2 text-sm">
              <div>
                <dt className="text-2xs text-fg-muted">Slack</dt>
                <dd className="font-figure tabular-nums">{slackText(r.slackDays)}</dd>
              </div>
              <div>
                <dt className="text-2xs text-fg-muted">N</dt>
                <dd className="font-figure tabular-nums">{formatVnd(r.need, { compact: true })}</dd>
              </div>
              <div>
                <dt className="text-2xs text-fg-muted">Tuần âm đầu</dt>
                <dd className="font-figure tabular-nums">{weekText(r.firstNegWeek)}</dd>
              </div>
            </dl>
            <div className="flex flex-wrap items-center gap-2">
              <TriggerChips codes={r.triggers} />
              {r.nonCredit ? <Badge variant="warning">NON_CREDIT_ONLY</Badge> : null}
              <span className="ml-auto" onClick={stopRowNav} onKeyDown={stopRowNav}>
                <FactChip fact={r.needFact} />
              </span>
            </div>
          </div>
        </li>
      ))}
    </ul>
  )
}

function Pagination({ page, pages, total, onPage }: { page: number; pages: number; total: number; onPage: (p: number) => void }) {
  const from = total === 0 ? 0 : page * PAGE_SIZE + 1
  const to = Math.min(total, (page + 1) * PAGE_SIZE)
  return (
    <nav aria-label="Phân trang" className="flex items-center justify-between gap-3 text-sm">
      <p className="text-fg-muted tabular-nums" aria-live="polite">
        {from}-{to} / {new Intl.NumberFormat('vi-VN').format(total)} hồ sơ
      </p>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={page === 0} onClick={() => onPage(page - 1)} aria-label="Trang trước">
          <ChevronLeft aria-hidden className="size-4" />
        </Button>
        <span className="font-figure tabular-nums">
          {page + 1} / {pages}
        </span>
        <Button variant="outline" size="sm" disabled={page >= pages - 1} onClick={() => onPage(page + 1)} aria-label="Trang sau">
          <ChevronRight aria-hidden className="size-4" />
        </Button>
      </div>
    </nav>
  )
}

/* ---------------- Page ---------------- */

function QueueSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Đang tải hàng đợi">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-44 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-96 rounded-xl" />
    </div>
  )
}

interface ScanState {
  source: Portfolio
  result: ScanResult
}

function QueueLoaded({ data }: { data: Portfolio }) {
  const navigate = useNavigate()
  const appendAudit = useAuditStore((s) => s.append)
  const initial = useMemo(() => runScan(data.smes), [data])
  const [rescan, setRescan] = useState<ScanState | null>(null)
  const scan = rescan && rescan.source === data ? rescan.result : initial
  const [filters, setFilters] = useState<QueueFilters>(INITIAL_FILTERS)
  const [page, setPage] = useState(0)

  const filtered = useMemo(() => applyFilters(scan.rows, filters), [scan, filters])
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, pages - 1)
  const visible = useMemo(() => filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE), [filtered, safePage])

  const patchFilters = useCallback((patch: Partial<QueueFilters>) => {
    setFilters((f) => ({ ...f, ...patch }))
    setPage(0)
  }, [])
  const resetFilters = useCallback(() => {
    setFilters(INITIAL_FILTERS)
    setPage(0)
  }, [])
  const open = useCallback((id: string) => navigate(`/cases/${id}`), [navigate])

  const rerun = () => {
    const result = runScan(data.smes)
    setRescan({ source: data, result })
    const p = { P1: 0, P2: 0, P3: 0 }
    let nonCredit = 0
    for (const r of result.rows) {
      if (r.priority) p[r.priority] += 1
      if (r.nonCredit) nonCredit += 1
    }
    const nf = new Intl.NumberFormat('vi-VN')
    appendAudit({
      actor: 'rm:RM_0412',
      actorKind: 'rm',
      action: 'TRIAGE_SCAN',
      caseId: null,
      businessToken: null,
      detail: `RM chạy lại quét ${nf.format(result.rows.length)} hồ sơ trong ${result.ms} ms; P1 ${p.P1}, P2 ${p.P2}, P3 ${p.P3}; ${nonCredit} hồ sơ NON_CREDIT_ONLY / LOW_PRIORITY`,
      traceId: newTraceId(),
      consentVersion: null,
    })
    toast.success('Đã chạy lại quét 06:00', `${nf.format(result.rows.length)} hồ sơ trong ${result.ms} ms. Đã ghi TRIAGE_SCAN vào nhật ký WORM.`)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Hàng đợi RM · US-01"
        title="Hàng đợi 06:00 ICT"
        description={`Kết quả quét ${new Intl.NumberFormat('vi-VN').format(scan.rows.length)} hồ sơ SME theo snapshot ${formatDate(data.asof)}. Quét trong ${scan.ms} ms, chấm điểm tất định, không dùng LLM.`}
        actions={
          <Button variant="accent" onClick={rerun}>
            <Play aria-hidden className="size-4" />
            Chạy lại quét 06:00
          </Button>
        }
      />
      <AdvisoryNotice compact />
      <KpiStrip rows={scan.rows} />
      <DemoRow data={data} rows={scan.rows} />

      <section aria-labelledby="list-heading" className="space-y-3">
        <h2 id="list-heading" className="text-lg font-semibold">
          Danh sách hồ sơ
        </h2>
        <FilterBar filters={filters} onChange={patchFilters} onReset={resetFilters} />
        {filtered.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="Không có hồ sơ phù hợp"
            description="Không hồ sơ nào khớp với bộ lọc hiện tại. Xoá bộ lọc để xem toàn bộ hàng đợi."
            actionLabel="Xoá bộ lọc"
            onAction={resetFilters}
          />
        ) : (
          <>
            <CaseTable rows={visible} onOpen={open} />
            <CaseCards rows={visible} onOpen={open} />
            <Pagination page={safePage} pages={pages} total={filtered.length} onPage={setPage} />
          </>
        )}
      </section>
    </div>
  )
}

export function QueuePage() {
  const state = usePortfolio()
  if (state.status === 'loading') {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Hàng đợi RM · US-01" title="Hàng đợi 06:00 ICT" description="Đang tải snapshot 1.350 hồ sơ." />
        <QueueSkeleton />
      </div>
    )
  }
  if (state.status === 'error') {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Hàng đợi RM · US-01" title="Hàng đợi 06:00 ICT" />
        <ErrorState title="Không thể tải hàng đợi" description={state.message} onRetry={state.retry} />
      </div>
    )
  }
  return <QueueLoaded data={state.data} />
}
