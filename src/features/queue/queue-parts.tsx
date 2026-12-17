import { useMemo } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { Link } from 'react-router'
import { ArrowRight, ExternalLink, KanbanSquare } from 'lucide-react'
import { AdvisoryNotice, FactChip, StatusBadge } from '@/components/shared'
import {
  Badge,
  Button,
  Checkbox,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui'
import { BlurFade, NumberTicker } from '@/components/ui/magic'
import { cardInteractive, cardVariants } from '@/components/ui/card'
import { CASES, DEMO_CASE_IDS, type DemoCaseId } from '@/data/cases'
import type { Portfolio } from '@/data/types'
import { analyzeCase } from '@/engine/analyze'
import type { PriorityCode, TriggerCode } from '@/engine/types'
import { WhyDisabled } from '@/features/case/why-disabled'
import { formatBillion, formatDate, formatVnd } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { QueueRow } from './queue-model'

export const TRIGGER_HINT: Record<TriggerCode, string> = {
  T01: 'Thiếu hụt thực tế',
  T02: 'Dưới đệm an toàn',
  T03: 'Khoản phải trả đến hạn',
  T04: 'Sự kiện đơn hàng',
  T05: 'Khoá P08',
  T06: 'Xung đột công nợ',
  T07: 'Sự kiện khác',
  T08: 'Thu hồi đồng ý',
}

export const slackText = (d: number | null): string => (d === null ? '—' : `${d} ngày`)
export const weekText = (w: number | null): string => (w === null ? '—' : `Tuần ${w}`)

export function PriorityBadge({ priority }: { priority: PriorityCode | null }) {
  if (priority === null) return <Badge variant="neutral">Theo dõi</Badge>
  return <StatusBadge kind="priority" value={priority} compact />
}

export function ScopeBadge({ scope }: { scope: 'm' | 'v' }) {
  return <Badge variant={scope === 'v' ? 'secondary' : 'outline'}>{scope === 'v' ? 'VPBank' : 'Thị trường'}</Badge>
}

function stopRowNav(e: { stopPropagation: () => void }) {
  e.stopPropagation()
}

/* ---------------- KPI strip ---------------- */

function Kpi({ label, children, hint, tone, index }: { label: string; children: ReactNode; hint?: string; tone?: string; index: number }) {
  return (
    <BlurFade delay={Math.min(index, 7) * 0.04} className={cn(cardVariants({ variant: 'raised' }), 'flex h-full flex-col gap-1 p-4')}>
      <dt className="text-xs font-medium text-fg-muted">{label}</dt>
      <dd className={cn('whitespace-nowrap font-mono text-xl font-semibold tabular-nums text-fg 2xl:text-2xl', tone)}>{children}</dd>
      {hint ? <dd className="text-2xs text-fg-muted">{hint}</dd> : null}
    </BlurFade>
  )
}

export function KpiStrip({ rows }: { rows: readonly QueueRow[] }) {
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
      <Kpi label="Ưu tiên P1" tone="text-p1" hint="Khoản phải trả trong 7 ngày" index={1}>
        <NumberTicker value={stats.count.P1} />
      </Kpi>
      <Kpi label="Ưu tiên P2" tone="text-p2" index={2}>
        <NumberTicker value={stats.count.P2} />
      </Kpi>
      <Kpi label="Ưu tiên P3" tone="text-p3" index={3}>
        <NumberTicker value={stats.count.P3} />
      </Kpi>
      <Kpi label="Chỉ phi tín dụng" hint="CIC nhóm 3-5 hoặc nợ quá hạn" index={4}>
        <NumberTicker value={stats.nonCredit} />
      </Kpi>
      <Kpi label="Tổng nhu cầu vốn N" hint={formatVnd(stats.need, { compact: true })} index={5}>
        {formatBillion(stats.need)}
      </Kpi>
    </dl>
  )
}

/* ---------------- Demo cases ---------------- */

export function DemoRow({ data, rows }: { data: Portfolio; rows: readonly QueueRow[] }) {
  const demos = useMemo(() => {
    const out: {
      id: DemoCaseId
      scope: 'm' | 'v'
      criticalDate: string | null
      slackDays: number | null
      need: number
      decision: ReturnType<typeof analyzeCase>['decision']
      row: QueueRow | undefined
    }[] = []
    for (const id of DEMO_CASE_IDS) {
      const sme = data.smes.find((s) => s.id === id)
      if (!sme) continue
      const a = analyzeCase(sme, { products: data.prods })
      out.push({ id, scope: sme.sc, criticalDate: a.forecast.criticalDate, slackDays: a.forecast.slackDays, need: a.forecast.N, decision: a.decision, row: rows.find((r) => r.id === id) })
    }
    return out
  }, [data, rows])

  return (
    <section aria-labelledby="demo-heading" className="space-y-3">
      <h2 id="demo-heading" className="text-lg font-semibold tracking-tight">
        Hồ sơ nổi bật
      </h2>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {demos.map((d, i) => (
          <li key={d.id}>
            <BlurFade delay={Math.min(i, 7) * 0.04} className="h-full">
              <Link
                to={`/app/cases/${d.id}`}
                state={{ from: '/app/queue' }}
                className={cn(cardInteractive, 'group flex h-full flex-col gap-3 rounded-card border border-border-subtle bg-surface-raised p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring')}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-semibold">{d.id}</span>
                  <span className="flex items-center gap-1.5">
                    <PriorityBadge priority={d.row?.priority ?? null} />
                    <ScopeBadge scope={d.scope} />
                  </span>
                </div>
                <p className="font-mono text-2xs text-fg-muted">{CASES[d.id].token}</p>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                  <div>
                    <dt className="text-2xs text-fg-muted">Ngày tới hạn</dt>
                    <dd className="font-mono tabular-nums">{d.criticalDate ? formatDate(d.criticalDate) : '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-2xs text-fg-muted">Còn lại</dt>
                    <dd className="font-mono tabular-nums">
                      {slackText(d.slackDays)} {d.row?.slackFact ? <FactChip fact={d.row.slackFact} /> : null}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-2xs text-fg-muted">Nhu cầu vốn N</dt>
                    <dd className="font-mono tabular-nums">
                      {formatBillion(d.need, 2)} {d.row ? <FactChip fact={d.row.needFact} /> : null}
                    </dd>
                  </div>
                </dl>
                <div className="mt-auto flex items-center justify-between gap-2 border-t border-border-subtle pt-3 text-sm">
                  <StatusBadge kind="decision" value={d.decision} />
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

/* ---------------- List ---------------- */

export function TriggerChips({ codes }: { codes: readonly TriggerCode[] }) {
  if (codes.length === 0) return <span className="text-fg-muted">—</span>
  return (
    <span className="flex flex-wrap gap-1">
      {codes.map((c) => (
        <span key={c} title={TRIGGER_HINT[c]} className="rounded-badge bg-surface-sunken px-1.5 py-0.5 font-mono text-2xs">
          {c}
        </span>
      ))}
    </span>
  )
}

export interface SelectionProps {
  selected: ReadonlySet<string>
  onToggle: (id: string) => void
  onTogglePage: (checked: boolean) => void
  inPipeline: ReadonlyMap<string, string>
}

export function CaseTable({ rows, onOpen, selection }: { rows: readonly QueueRow[]; onOpen: (row: QueueRow) => void; selection: SelectionProps }) {
  const onKey = (e: KeyboardEvent<HTMLTableRowElement>, row: QueueRow) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onOpen(row)
    }
  }
  const selectedOnPage = rows.filter((r) => selection.selected.has(r.id)).length
  const pageState: boolean | 'indeterminate' = selectedOnPage === 0 ? false : selectedOnPage === rows.length ? true : 'indeterminate'

  return (
    <TooltipProvider delayDuration={200}>
      <div className="hidden overflow-x-auto rounded-card border border-border-subtle bg-surface-raised md:block">
        <Table className="min-w-[56rem]">
          <TableHeader>
            <TableRow>
              <TableHead scope="col" className="w-10">
                <Checkbox checked={pageState} onCheckedChange={(v) => selection.onTogglePage(v === true)} aria-label="Chọn tất cả hồ sơ trên trang này" />
              </TableHead>
              <TableHead scope="col">Hồ sơ</TableHead>
              <TableHead scope="col">Ngành</TableHead>
              <TableHead scope="col">Ưu tiên</TableHead>
              <TableHead scope="col">Phạm vi</TableHead>
              <TableHead scope="col">Trigger</TableHead>
              <TableHead scope="col" className="text-right">Còn lại</TableHead>
              <TableHead scope="col" className="text-right">Nhu cầu N</TableHead>
              <TableHead scope="col">Tuần âm đầu</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow
                key={r.id}
                tabIndex={0}
                onClick={() => onOpen(r)}
                onKeyDown={(e) => onKey(e, r)}
                aria-label={`Xem nhanh hồ sơ ${r.id}`}
                data-state={selection.selected.has(r.id) ? 'selected' : undefined}
                className="cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              >
                <TableCell onClick={stopRowNav} onKeyDown={stopRowNav}>
                  <Checkbox checked={selection.selected.has(r.id)} onCheckedChange={() => selection.onToggle(r.id)} aria-label={`Chọn hồ sơ ${r.id}`} />
                </TableCell>
                <TableCell>
                  <span className="font-mono font-medium">{r.id}</span>
                  <span className="block font-mono text-2xs text-fg-muted">
                    {r.token}
                    {selection.inPipeline.has(r.id) ? ' · trong pipeline' : ''}
                  </span>
                </TableCell>
                <TableCell>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="block max-w-36 truncate">{r.industry}</span>
                    </TooltipTrigger>
                    <TooltipContent>{r.industry}{r.hkd ? ' · Hộ kinh doanh' : ''}</TooltipContent>
                  </Tooltip>
                  {r.hkd ? <span className="text-2xs text-fg-muted">HKD</span> : null}
                </TableCell>
                <TableCell>
                  <span className="flex flex-wrap items-center gap-1">
                    <PriorityBadge priority={r.priority} />
                    {r.nonCredit ? (
                      <Badge variant="warning" title="CIC nhóm 3-5 hoặc nợ quá hạn: chỉ đề xuất giải pháp phi tín dụng">
                        Phi tín dụng
                      </Badge>
                    ) : null}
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
                  <span className="whitespace-nowrap">{formatVnd(r.need, { compact: true })}</span>
                  <span className="ml-1" onClick={stopRowNav} onKeyDown={stopRowNav}>
                    <FactChip fact={r.needFact} />
                  </span>
                </TableCell>
                <TableCell className="font-mono tabular-nums">{weekText(r.firstNegWeek)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </TooltipProvider>
  )
}

export function CaseCards({ rows, onOpen, selection }: { rows: readonly QueueRow[]; onOpen: (row: QueueRow) => void; selection: SelectionProps }) {
  return (
    <ul className="space-y-3 md:hidden">
      {rows.map((r) => (
        <li key={r.id} className="flex items-start gap-3 rounded-card border border-border-subtle bg-surface-raised p-4">
          <Checkbox className="mt-1" checked={selection.selected.has(r.id)} onCheckedChange={() => selection.onToggle(r.id)} aria-label={`Chọn hồ sơ ${r.id}`} />
          <div
            onClick={() => onOpen(r)}
            className="min-w-0 flex-1 cursor-pointer space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                aria-label={`Xem nhanh hồ sơ ${r.id}`}
                onClick={(e) => {
                  e.stopPropagation()
                  onOpen(r)
                }}
                className="rounded-input font-mono font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {r.id}
              </button>
              <span className="flex items-center gap-1.5">
                <PriorityBadge priority={r.priority} />
                <ScopeBadge scope={r.scope} />
              </span>
            </div>
            <p className="truncate text-xs text-fg-muted">
              <span className="font-mono">{r.token}</span> · {r.industry}
              {r.hkd ? ' · HKD' : ''}
            </p>
            <dl className="grid grid-cols-3 gap-2 text-sm">
              <div>
                <dt className="text-2xs text-fg-muted">Còn lại</dt>
                <dd className="font-mono tabular-nums">{slackText(r.slackDays)}</dd>
              </div>
              <div>
                <dt className="text-2xs text-fg-muted">N</dt>
                <dd className="font-mono tabular-nums">{formatVnd(r.need, { compact: true })}</dd>
              </div>
              <div>
                <dt className="text-2xs text-fg-muted">Tuần âm đầu</dt>
                <dd className="font-mono tabular-nums">{weekText(r.firstNegWeek)}</dd>
              </div>
            </dl>
            <div className="flex flex-wrap items-center gap-2">
              <TriggerChips codes={r.triggers} />
              {r.nonCredit ? <Badge variant="warning">Phi tín dụng</Badge> : null}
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

/* ---------------- Quick view ---------------- */

function Sparkline({ values, minWeek }: { values: readonly number[]; minWeek: number }) {
  const w = 300
  const h = 72
  const min = Math.min(0, ...values)
  const max = Math.max(0, ...values)
  const span = max - min || 1
  const x = (i: number) => (i / Math.max(1, values.length - 1)) * w
  const y = (v: number) => h - ((v - min) / span) * (h - 8) - 4
  const points = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const lowest = values[minWeek] ?? 0
  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Số dư tiền B(k) 26 tuần, thấp nhất ${formatVnd(lowest, { compact: true })} ở tuần ${minWeek}`} className="h-20 w-full text-accent">
      <line x1={0} x2={w} y1={y(0)} y2={y(0)} stroke="currentColor" strokeOpacity={0.35} strokeDasharray="4 4" />
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(minWeek)} cy={y(lowest)} r={4} className="fill-danger" />
    </svg>
  )
}

export interface QuickViewProps {
  row: QueueRow | null
  data: Portfolio
  pipelineCaseId: string | undefined
  canAdd: boolean
  addReason: string | null
  onClose: () => void
  onOpenCase: (id: string) => void
  onAdd: (row: QueueRow) => void
  onOpenPipeline: (caseId: string) => void
}

export function QuickView({ row, data, pipelineCaseId, canAdd, addReason, onClose, onOpenCase, onAdd, onOpenPipeline }: QuickViewProps) {
  const analysis = useMemo(() => {
    if (!row) return null
    const sme = data.smes.find((s) => s.id === row.id)
    return sme ? analyzeCase(sme, { products: data.prods }) : null
  }, [row, data])

  return (
    <Sheet open={row !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        {row ? (
          <>
            <SheetHeader>
              <SheetTitle className="flex flex-wrap items-center gap-2">
                <span className="font-mono">{row.id}</span>
                <PriorityBadge priority={row.priority} />
                <ScopeBadge scope={row.scope} />
              </SheetTitle>
              <SheetDescription>
                <span className="font-mono">{row.token}</span> · {row.industry}
                {row.hkd ? ' · Hộ kinh doanh' : ''}
              </SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <div>
                  <dt className="text-2xs text-fg-muted">Nhu cầu vốn N</dt>
                  <dd className="font-mono text-base font-semibold tabular-nums">
                    {formatVnd(row.need, { compact: true })} <FactChip fact={row.needFact} />
                  </dd>
                </div>
                <div>
                  <dt className="text-2xs text-fg-muted">Còn lại đến hạn</dt>
                  <dd className="font-mono text-base font-semibold tabular-nums">
                    {slackText(row.slackDays)} {row.slackFact ? <FactChip fact={row.slackFact} /> : null}
                  </dd>
                </div>
                <div>
                  <dt className="text-2xs text-fg-muted">Ngày tới hạn</dt>
                  <dd className="font-mono tabular-nums">{row.criticalDate ? formatDate(row.criticalDate) : '—'}</dd>
                </div>
                <div>
                  <dt className="text-2xs text-fg-muted">Tuần âm đầu tiên</dt>
                  <dd className="font-mono tabular-nums">{weekText(row.firstNegWeek)}</dd>
                </div>
                <div>
                  <dt className="text-2xs text-fg-muted">Số dư thấp nhất</dt>
                  <dd className="font-mono tabular-nums">{formatVnd(row.minB, { compact: true })}</dd>
                </div>
                <div>
                  <dt className="text-2xs text-fg-muted">Trigger</dt>
                  <dd>
                    <TriggerChips codes={row.triggers} />
                  </dd>
                </div>
              </dl>

              {analysis ? (
                <section aria-label="Dòng tiền 26 tuần" className="space-y-2">
                  <h3 className="text-sm font-semibold">Số dư tiền B(k), 26 tuần</h3>
                  <Sparkline values={analysis.forecast.B} minWeek={analysis.forecast.minWeek} />
                  <p className="text-2xs text-fg-muted">Đường nét đứt là mốc 0. Chấm đỏ là tuần thấp nhất (tuần {analysis.forecast.minWeek}).</p>
                  <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3 text-sm">
                    <span className="text-fg-muted">Kết luận sơ bộ:</span>
                    <StatusBadge kind="decision" value={analysis.decision} />
                  </div>
                  <AdvisoryNotice compact />
                </section>
              ) : null}
              {row.nonCredit ? (
                <p className="rounded-input border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
                  CIC nhóm 3-5 hoặc nợ quá hạn: hồ sơ chỉ đề xuất giải pháp phi tín dụng.
                </p>
              ) : null}
              {pipelineCaseId ? (
                <p className="text-sm text-fg-muted">
                  Hồ sơ đã có trong pipeline{pipelineCaseId !== row.id ? ` (mã ${pipelineCaseId})` : ''}.
                </p>
              ) : null}
            </div>
            <SheetFooter className="flex flex-wrap gap-2">
              <Button variant="accent" onClick={() => onOpenCase(row.id)}>
                <ExternalLink aria-hidden /> Mở hồ sơ
              </Button>
              {pipelineCaseId ? (
                <Button variant="outline" onClick={() => onOpenPipeline(pipelineCaseId)}>
                  <KanbanSquare aria-hidden /> Xem trong pipeline
                </Button>
              ) : (
                <WhyDisabled reason={addReason}>
                  <Button variant="outline" disabled={!canAdd} onClick={() => onAdd(row)}>
                    <KanbanSquare aria-hidden /> Đưa vào pipeline
                  </Button>
                </WhyDisabled>
              )}
            </SheetFooter>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
