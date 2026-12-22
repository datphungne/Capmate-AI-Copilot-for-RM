import { AUDIT_ACTION_LABELS } from '@/features/dashboard/labels'
import { useEffect, useMemo, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { ChevronLeft, ChevronRight, Download, FileSearch, ListTree, Lock, ShieldAlert, ShieldCheck, Table2 } from 'lucide-react'
import { DataToolbar, PageHeader } from '@/components/shared'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  Skeleton,
  SheetContent,
  SheetDescription,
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
  toast,
} from '@/components/ui'
import { verifyChain, type AuditActorKind, type AuditEntry } from '@/data/audit'
import { usePermissions } from '@/hooks/usePermissions'
import { simulateLatency } from '@/lib/persist'
import { useAuditStore } from '@/store/auditStore'
import { cn } from '@/lib/utils'

const ACTOR_LABEL: Record<AuditActorKind, string> = {
  system: 'Hệ thống',
  agent: 'Agent',
  rm: 'RM',
  customer: 'Khách hàng',
  credit: 'Thẩm định',
}

const ACTOR_VARIANT: Record<AuditActorKind, 'neutral' | 'info' | 'secondary' | 'accent' | 'warning'> = {
  system: 'neutral',
  agent: 'info',
  rm: 'secondary',
  customer: 'accent',
  credit: 'warning',
}

const NO_CASE = '__none__'

interface Filters {
  caseId: string
  actorKind: 'all' | AuditActorKind
  action: string
  search: string
}

const INITIAL: Filters = { caseId: 'all', actorKind: 'all', action: 'all', search: '' }

function formatTs(ts: string): string {
  // ISO with +07:00 offset: show as dd/MM/yyyy HH:mm:ss ICT without timezone conversion.
  const [date = '', time = ''] = ts.split('T')
  const [y, m, d] = date.split('-')
  return `${d}/${m}/${y} ${time.slice(0, 8)}`
}

function matches(e: AuditEntry, f: Filters): boolean {
  if (f.caseId === NO_CASE ? e.caseId !== null : f.caseId !== 'all' && e.caseId !== f.caseId) return false
  if (f.actorKind !== 'all' && e.actorKind !== f.actorKind) return false
  if (f.action !== 'all' && e.action !== f.action) return false
  const q = f.search.trim().toLowerCase()
  if (!q) return true
  return [e.detail, e.actor, e.action, e.caseId ?? '', e.businessToken ?? '', e.traceId, e.hash].some((s) => s.toLowerCase().includes(q))
}

function IntegrityBanner({ brokenSeq, total }: { brokenSeq: number | null; total: number }) {
  const ok = brokenSeq === null
  const Icon = ok ? ShieldCheck : ShieldAlert
  return (
    <div
      role="status"
      className={cn(
        'flex items-start gap-3 rounded-xl border p-4',
        ok ? 'border-success bg-success-soft text-success' : 'border-danger bg-danger-soft text-danger',
      )}
    >
      <Icon aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div className="text-sm">
        <p className="font-semibold">
          {ok ? `Chuỗi băm toàn vẹn: ${total} bản ghi liên kết đúng` : `Chuỗi băm bị đứt tại seq #${brokenSeq}`}
        </p>
        <p className="text-fg">
          {ok
            ? 'Mỗi bản ghi mang hash của bản ghi trước. Không có thao tác sửa hoặc xoá nào được phép.'
            : 'Cần báo bộ phận kiểm soát nội bộ. Nhật ký không thể sửa tại giao diện này.'}
        </p>
      </div>
    </div>
  )
}

function EditRateCard({ entries }: { entries: readonly AuditEntry[] }) {
  const { edits, drafts } = useMemo(() => {
    // Count cases, not edits: one draft edited three times is still one edited draft.
    const casesWith = (action: AuditEntry['action']) => new Set(entries.filter((x) => x.action === action && x.caseId).map((x) => x.caseId))
    const drafted = casesWith('DRAFT_GENERATED')
    return { edits: [...casesWith('RM_EDIT')].filter((id) => drafted.has(id)).length, drafts: drafted.size }
  }, [entries])
  const pct = drafts === 0 ? null : Math.round((edits / drafts) * 100)

  return (
    <Card variant="raised" className="flex flex-col gap-2 p-4">
      <p className="text-xs font-medium text-fg-muted">Tỷ lệ RM chỉnh sửa bản nháp</p>
      <p className="font-figure text-2xl font-semibold tabular-nums">{pct === null ? '—' : `${pct}%`}</p>
      <p className="text-xs text-fg-muted tabular-nums">
        {edits}/{drafts} hồ sơ có bản nháp đã được RM chỉnh sửa
      </p>
      <p className="text-2xs text-fg-muted">
        Chỉ số giám sát chất lượng bản nháp, không dùng để đánh giá cá nhân RM.
      </p>
    </Card>
  )
}

function DetailRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-2xs uppercase tracking-wide text-fg-muted">{label}</dt>
      <dd className={cn('break-all text-sm', mono && 'font-mono')}>{value}</dd>
    </div>
  )
}

function EntrySheet({ entry, onClose }: { entry: AuditEntry | null; onClose: () => void }) {
  return (
    <Sheet open={entry !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        {entry ? (
          <>
            <SheetHeader>
              <SheetTitle>
                #{entry.seq} · {AUDIT_ACTION_LABELS[entry.action]}
              </SheetTitle>
              <SheetDescription>Bản ghi chỉ đọc, không thể sửa hoặc xoá. Định danh đã được che.</SheetDescription>
            </SheetHeader>
            <dl className="space-y-3 overflow-y-auto pr-1">
              <DetailRow label="Thời điểm (ICT)" value={formatTs(entry.ts)} mono />
              <DetailRow label="Tác nhân" value={`${entry.actor} (${ACTOR_LABEL[entry.actorKind]})`} mono />
              <DetailRow label="Hồ sơ" value={entry.caseId ? `${entry.caseId} · ${entry.businessToken ?? ''}` : 'Không gắn hồ sơ'} mono />
              <DetailRow label="Nội dung" value={entry.detail} />
              <DetailRow label="trace_id" value={entry.traceId} mono />
              <DetailRow label="Phiên bản dữ liệu" value={entry.snapshotVersion} mono />
              <DetailRow label="Phiên bản đồng ý" value={entry.consentVersion ?? 'Không áp dụng'} mono />
              <DetailRow label="prevHash" value={entry.prevHash} mono />
              <DetailRow label="hash" value={entry.hash} mono />
            </dl>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}

const PAGE_SIZE = 25

type ViewMode = 'table' | 'timeline'
type LoadState = 'loading' | 'ready' | 'error'

function AuditSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Đang tải nhật ký">
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[2fr_1fr]">
        <Skeleton className="h-20 rounded-card" />
        <Skeleton className="h-20 rounded-card" />
      </div>
      <Skeleton className="h-12 rounded-card" />
      <Skeleton className="h-80 rounded-card" />
    </div>
  )
}

function csvCell(v: string): string {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

function download(name: string, mime: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

function Timeline({ rows, onSelect }: { rows: readonly AuditEntry[]; onSelect: (e: AuditEntry) => void }) {
  return (
    <ol className="space-y-1 border-l border-border-strong pl-5" aria-label="Dòng thời gian nhật ký">
      {rows.map((e) => (
        <li key={e.seq} className="relative">
          <span aria-hidden className="absolute -left-[1.62rem] top-4 size-2.5 rounded-full bg-accent" />
          <button
            type="button"
            onClick={() => onSelect(e)}
            className="flex w-full flex-col gap-1 rounded-input px-3 py-2 text-left transition-colors hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span className="flex flex-wrap items-center gap-2">
              <Badge variant={ACTOR_VARIANT[e.actorKind]}>{ACTOR_LABEL[e.actorKind]}</Badge>
              <span className="text-sm font-semibold">{AUDIT_ACTION_LABELS[e.action]}</span>
              {e.caseId ? <span className="font-mono text-2xs text-fg-muted">{e.caseId} · {e.businessToken}</span> : null}
              <span className="ml-auto font-figure text-2xs tabular-nums text-fg-muted">#{e.seq} · {formatTs(e.ts)}</span>
            </span>
            <span className="line-clamp-2 text-sm text-fg">{e.detail}</span>
          </button>
        </li>
      ))}
    </ol>
  )
}

function AuditLoaded() {
  const entries = useAuditStore((s) => s.entries)
  const [filters, setFilters] = useState<Filters>(INITIAL)
  const [selected, setSelected] = useState<AuditEntry | null>(null)
  const [view, setView] = useState<ViewMode>('table')
  const [page, setPage] = useState(0)

  const brokenSeq = useMemo(() => verifyChain(entries), [entries])
  const caseIds = useMemo(() => [...new Set(entries.flatMap((e) => (e.caseId ? [e.caseId] : [])))].sort(), [entries])
  const actions = useMemo(() => [...new Set(entries.map((e) => e.action))].sort(), [entries])
  const rows = useMemo(() => entries.filter((e) => matches(e, filters)).reverse(), [entries, filters])
  const nonSearchFilters = (filters.caseId !== 'all' ? 1 : 0) + (filters.actorKind !== 'all' ? 1 : 0) + (filters.action !== 'all' ? 1 : 0)
  const isFiltered = nonSearchFilters > 0 || filters.search !== ''

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const safePage = Math.min(page, pages - 1)
  const visible = rows.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)

  const patch = (p: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...p }))
    setPage(0)
  }
  const reset = () => {
    setFilters(INITIAL)
    setPage(0)
  }

  const exportJson = () => {
    download(`capmate-audit-${rows.length}-ban-ghi.json`, 'application/json', JSON.stringify(rows, null, 2))
    toast.success('Đã xuất nhật ký', `${rows.length} bản ghi đang hiển thị (JSON, đã che PII).`)
  }
  const exportCsv = () => {
    const head = ['seq', 'ts', 'actor', 'action', 'caseId', 'businessToken', 'detail', 'traceId', 'hash']
    const lines = rows.map((e) => [String(e.seq), e.ts, e.actor, e.action, e.caseId ?? '', e.businessToken ?? '', e.detail, e.traceId, e.hash].map(csvCell).join(','))
    download(`capmate-audit-${rows.length}-ban-ghi.csv`, 'text/csv;charset=utf-8', [head.join(','), ...lines].join('\n'))
    toast.success('Đã xuất nhật ký', `${rows.length} bản ghi đang hiển thị (CSV, đã che PII).`)
  }

  const onRowKey = (e: KeyboardEvent<HTMLTableRowElement>, entry: AuditEntry) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      setSelected(entry)
    }
  }

  const selects = (
    <>
      <Select value={filters.caseId} onValueChange={(v) => patch({ caseId: v })}>
        <SelectTrigger aria-label="Lọc theo hồ sơ" className="w-40">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Mọi hồ sơ</SelectItem>
          <SelectItem value={NO_CASE}>Không gắn hồ sơ</SelectItem>
          {caseIds.map((id) => (
            <SelectItem key={id} value={id}>
              {id}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={filters.actorKind} onValueChange={(v) => patch({ actorKind: v as Filters['actorKind'] })}>
        <SelectTrigger aria-label="Lọc theo loại tác nhân" className="w-40">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Mọi tác nhân</SelectItem>
          {(Object.keys(ACTOR_LABEL) as AuditActorKind[]).map((k) => (
            <SelectItem key={k} value={k}>
              {ACTOR_LABEL[k]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={filters.action} onValueChange={(v) => patch({ action: v })}>
        <SelectTrigger aria-label="Lọc theo hành động" className="w-48">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Mọi hành động</SelectItem>
          {actions.map((a) => (
            <SelectItem key={a} value={a}>
              {AUDIT_ACTION_LABELS[a]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  )

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Kiểm toán"
        title="Nhật ký hoạt động"
        description="Bản ghi chỉ được thêm vào cuối và nối với nhau bằng hash. Không có thao tác sửa hay xoá."
        actions={
          <>
            <Button variant="outline" onClick={exportCsv} disabled={rows.length === 0}>
              <Download aria-hidden className="size-4" />
              Xuất CSV
            </Button>
            <Button variant="outline" onClick={exportJson} disabled={rows.length === 0}>
              <Download aria-hidden className="size-4" />
              Xuất JSON ({rows.length})
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[2fr_1fr]">
        <IntegrityBanner brokenSeq={brokenSeq} total={entries.length} />
        <EditRateCard entries={entries} />
      </div>

      <DataToolbar
        searchValue={filters.search}
        onSearchChange={(v) => patch({ search: v })}
        searchPlaceholder="Nội dung, trace_id, hash, BIZ_xxxx"
        searchLabel="Tìm trong nhật ký"
        filters={selects}
        activeFilterCount={nonSearchFilters}
        onClearFilters={reset}
        resultSummary={`${new Intl.NumberFormat('vi-VN').format(rows.length)} / ${new Intl.NumberFormat('vi-VN').format(entries.length)} bản ghi${isFiltered ? ' (đang lọc)' : ''}. Mới nhất ở trên cùng.`}
        actions={
          <div role="group" aria-label="Kiểu hiển thị" className="flex rounded-input border border-border-strong p-0.5">
            {([
              ['table', 'Bảng', Table2],
              ['timeline', 'Dòng thời gian', ListTree],
            ] as const).map(([key, label, Icon]) => (
              <Button key={key} size="sm" variant={view === key ? 'primary' : 'ghost'} aria-pressed={view === key} onClick={() => setView(key)}>
                <Icon aria-hidden /> {label}
              </Button>
            ))}
          </div>
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          icon={FileSearch}
          title="Không có bản ghi phù hợp"
          description="Không bản ghi nào khớp với bộ lọc hiện tại."
          actionLabel="Xoá bộ lọc"
          onAction={reset}
        />
      ) : view === 'timeline' ? (
        <Timeline rows={visible} onSelect={setSelected} />
      ) : (
        <div className="overflow-x-auto rounded-card border border-border-subtle bg-surface-raised">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead scope="col" className="text-right">Seq</TableHead>
                <TableHead scope="col">Thời điểm (ICT)</TableHead>
                <TableHead scope="col">Tác nhân</TableHead>
                <TableHead scope="col">Hành động</TableHead>
                <TableHead scope="col">Hồ sơ</TableHead>
                <TableHead scope="col">Nội dung</TableHead>
                <TableHead scope="col">Hash</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((e) => (
                <TableRow
                  key={e.seq}
                  tabIndex={0}
                  aria-label={`Xem chi tiết bản ghi ${e.seq}`}
                  onClick={() => setSelected(e)}
                  onKeyDown={(ev) => onRowKey(ev, e)}
                  className={cn(
                    'cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
                    brokenSeq !== null && e.seq >= brokenSeq && 'bg-danger-soft',
                  )}
                >
                  <TableCell numeric>{e.seq}</TableCell>
                  <TableCell className="whitespace-nowrap font-figure text-xs tabular-nums">{formatTs(e.ts)}</TableCell>
                  <TableCell>
                    <Badge variant={ACTOR_VARIANT[e.actorKind]}>{ACTOR_LABEL[e.actorKind]}</Badge>
                  </TableCell>
                  <TableCell className="text-sm">{AUDIT_ACTION_LABELS[e.action]}</TableCell>
                  <TableCell>
                    {e.caseId ? (
                      <>
                        <span className="font-mono text-xs">{e.caseId}</span>
                        <span className="block font-mono text-2xs text-fg-muted">{e.businessToken}</span>
                      </>
                    ) : (
                      <span className="text-fg-muted">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <TooltipProvider delayDuration={200}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span className="line-clamp-2 min-w-64 max-w-xl text-sm">{e.detail}</span>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-sm">{e.detail}</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </TableCell>
                  <TableCell className="font-mono text-2xs text-fg-muted">{e.hash}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {rows.length > 0 ? (
        <nav aria-label="Phân trang" className="flex items-center justify-between gap-3 text-sm">
          <p className="flex items-center gap-2 text-xs text-fg-muted">
            <Lock aria-hidden className="size-3.5 shrink-0" />
            Định danh doanh nghiệp chỉ hiển thị dưới dạng token đã che.
          </p>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={safePage === 0} onClick={() => setPage(safePage - 1)} aria-label="Trang trước">
              <ChevronLeft aria-hidden />
            </Button>
            <span className="font-figure tabular-nums">
              {safePage + 1} / {pages}
            </span>
            <Button variant="outline" size="sm" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)} aria-label="Trang sau">
              <ChevronRight aria-hidden />
            </Button>
          </div>
        </nav>
      ) : null}

      <EntrySheet entry={selected} onClose={() => setSelected(null)} />
    </div>
  )
}

export function AuditPage() {
  const { permissions } = usePermissions()
  const [load, setLoad] = useState<LoadState>('loading')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let alive = true
    simulateLatency(300).then(
      () => alive && setLoad('ready'),
      () => alive && setLoad('error'),
    )
    return () => {
      alive = false
    }
  }, [attempt])

  if (!permissions.canSeeAudit)
    return (
      <EmptyState
        icon={Lock}
        title="Vai trò của bạn không xem được nhật ký"
        description="Nhật ký kiểm toán chỉ mở cho chuyên viên QHKH và quản trị rủi ro."
      />
    )
  if (load === 'loading')
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Kiểm toán" title="Nhật ký hoạt động" />
        <AuditSkeleton />
      </div>
    )
  if (load === 'error')
    return (
      <ErrorState
        title="Không tải được nhật ký"
        description="Kiểm tra kết nối rồi thử lại."
        onRetry={() => {
          setLoad('loading')
          setAttempt((n) => n + 1)
        }}
      />
    )
  return <AuditLoaded />
}
