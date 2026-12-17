import { useMemo, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Download, FileSearch, Lock, Search, ShieldAlert, ShieldCheck } from 'lucide-react'
import { PageHeader } from '@/components/shared'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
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
  toast,
} from '@/components/ui'
import { verifyChain, type AuditActorKind, type AuditEntry } from '@/data/audit'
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
          {ok ? `Chuỗi băm toàn vẹn: ${total} bản ghi khớp prevHash → hash` : `Chuỗi băm bị đứt tại seq #${brokenSeq}`}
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
    let e = 0
    let d = 0
    for (const x of entries) {
      if (x.action === 'RM_EDIT') e += 1
      if (x.action === 'DRAFT_GENERATED') d += 1
    }
    return { edits: e, drafts: d }
  }, [entries])
  const pct = drafts === 0 ? null : Math.round((edits / drafts) * 100)

  return (
    <Card variant="raised" className="flex flex-col gap-2 p-4">
      <p className="text-xs font-medium text-fg-muted">Tỷ lệ RM chỉnh sửa bản nháp</p>
      <p className="font-figure text-2xl font-semibold tabular-nums">{pct === null ? '—' : `${pct}%`}</p>
      <p className="text-xs text-fg-muted tabular-nums">
        {edits} lần RM_EDIT trên {drafts} bản nháp DRAFT_GENERATED
      </p>
      <p className="text-2xs text-fg-muted">
        Chỉ số giám sát chất lượng bản nháp của agent, giúp cải thiện mẫu câu và dữ liệu. Không dùng để đánh giá cá nhân RM; chỉnh sửa là một phần bình thường của quy trình rà soát.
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
                #{entry.seq} · <span className="font-mono">{entry.action}</span>
              </SheetTitle>
              <SheetDescription>Bản ghi WORM: chỉ đọc, không thể sửa hoặc xoá. Định danh đã được che (PII mask).</SheetDescription>
            </SheetHeader>
            <dl className="space-y-3 overflow-y-auto pr-1">
              <DetailRow label="Thời điểm (ICT)" value={formatTs(entry.ts)} mono />
              <DetailRow label="Tác nhân" value={`${entry.actor} (${ACTOR_LABEL[entry.actorKind]})`} mono />
              <DetailRow label="Hồ sơ" value={entry.caseId ? `${entry.caseId} · ${entry.businessToken ?? ''}` : 'Không gắn hồ sơ'} mono />
              <DetailRow label="Nội dung" value={entry.detail} />
              <DetailRow label="trace_id" value={entry.traceId} mono />
              <DetailRow label="Phiên bản snapshot" value={entry.snapshotVersion} mono />
              <DetailRow label="Phiên bản đồng ý (consent)" value={entry.consentVersion ?? 'Không áp dụng'} mono />
              <DetailRow label="prevHash" value={entry.prevHash} mono />
              <DetailRow label="hash" value={entry.hash} mono />
            </dl>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}

export function AuditPage() {
  const entries = useAuditStore((s) => s.entries)
  const [filters, setFilters] = useState<Filters>(INITIAL)
  const [selected, setSelected] = useState<AuditEntry | null>(null)

  const brokenSeq = useMemo(() => verifyChain(entries), [entries])
  const caseIds = useMemo(() => [...new Set(entries.flatMap((e) => (e.caseId ? [e.caseId] : [])))].sort(), [entries])
  const actions = useMemo(() => [...new Set(entries.map((e) => e.action))].sort(), [entries])
  const rows = useMemo(() => entries.filter((e) => matches(e, filters)).reverse(), [entries, filters])
  const isFiltered = filters.caseId !== 'all' || filters.actorKind !== 'all' || filters.action !== 'all' || filters.search !== ''

  const patch = (p: Partial<Filters>) => setFilters((f) => ({ ...f, ...p }))

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `capmate-audit-${rows.length}-ban-ghi.json`
    a.click()
    URL.revokeObjectURL(url)
    toast.success('Đã xuất nhật ký', `${rows.length} bản ghi đang hiển thị (JSON, đã che PII).`)
  }

  const onRowKey = (e: KeyboardEvent<HTMLTableRowElement>, entry: AuditEntry) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      setSelected(entry)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Kiểm toán · NFR-06"
        title="Nhật ký WORM"
        description="Nhật ký ghi một lần, đọc nhiều lần (write-once, read-many). Bản ghi chỉ được thêm vào cuối, nối với nhau bằng hash. Giao diện này không có thao tác sửa hay xoá."
        actions={
          <Button variant="outline" onClick={exportJson} disabled={rows.length === 0}>
            <Download aria-hidden className="size-4" />
            Xuất JSON ({rows.length})
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[2fr_1fr]">
        <IntegrityBanner brokenSeq={brokenSeq} total={entries.length} />
        <EditRateCard entries={entries} />
      </div>

      <div className="grid gap-3 rounded-xl border border-border bg-surface-raised p-4 md:grid-cols-2 xl:grid-cols-5" role="search">
        <label className="relative block xl:col-span-2">
          <span className="sr-only">Tìm trong nhật ký</span>
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-muted" />
          <Input
            value={filters.search}
            onChange={(e) => patch({ search: e.target.value })}
            placeholder="Nội dung, trace_id, hash, BIZ_xxxx"
            className="pl-9"
          />
        </label>
        <Select value={filters.caseId} onValueChange={(v) => patch({ caseId: v })}>
          <SelectTrigger aria-label="Lọc theo hồ sơ">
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
          <SelectTrigger aria-label="Lọc theo loại tác nhân">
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
          <SelectTrigger aria-label="Lọc theo hành động">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Mọi hành động</SelectItem>
            {actions.map((a) => (
              <SelectItem key={a} value={a}>
                {a}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={FileSearch}
          title="Không có bản ghi phù hợp"
          description="Không bản ghi nào khớp với bộ lọc hiện tại."
          actionLabel="Xoá bộ lọc"
          onAction={() => setFilters(INITIAL)}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-surface-raised">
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
              {rows.map((e) => (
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
                  <TableCell className="whitespace-nowrap font-mono text-xs tabular-nums">{formatTs(e.ts)}</TableCell>
                  <TableCell>
                    <Badge variant={ACTOR_VARIANT[e.actorKind]}>{ACTOR_LABEL[e.actorKind]}</Badge>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{e.action}</TableCell>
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
                    <span className="line-clamp-2 min-w-64 max-w-xl text-sm">{e.detail}</span>
                  </TableCell>
                  <TableCell className="font-mono text-2xs text-fg-muted">{e.hash}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <p className="flex items-start gap-2 text-xs text-fg-muted">
        <Lock aria-hidden className="mt-0.5 size-3.5 shrink-0" />
        {rows.length} / {entries.length} bản ghi{isFiltered ? ' (đang lọc)' : ''}. Mới nhất ở trên cùng. Mọi định danh doanh nghiệp chỉ hiển thị dưới dạng token đã che.
      </p>

      <EntrySheet entry={selected} onClose={() => setSelected(null)} />
    </div>
  )
}
