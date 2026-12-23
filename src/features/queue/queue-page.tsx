import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Bookmark, ChevronLeft, ChevronRight, Download, KanbanSquare, ListFilter, Play, SearchX, Trash2, X } from 'lucide-react'
import { ConfirmDialog, DataToolbar, PageHeader } from '@/components/shared'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  ErrorState,
  Input,
  Label,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  toast,
} from '@/components/ui'
import type { Portfolio } from '@/data/types'
import type { TriggerCode } from '@/engine/types'
import { WhyDisabled } from '@/features/case/why-disabled'
import { addDaysIso, pipelineIndex, queueSourceNote } from '@/features/pipeline/pipeline-model'
import { usePermissions } from '@/hooks/usePermissions'
import { usePortfolio } from '@/hooks/usePortfolio'
import { formatDate } from '@/lib/format'
import { scanScope, type ScanScope } from '@/data/scan-scope'
import { cn } from '@/lib/utils'
import { newTraceId, useAuditStore } from '@/store/auditStore'
import { useCaseStore } from '@/store/caseStore'
import { useConsentStore } from '@/store/consentStore'
import { usePrefsStore, type QueuePreset } from '@/store/prefsStore'
import {
  INITIAL_FILTERS,
  filtersFromParams,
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
import { CaseCards, CaseTable, DemoRow, KpiStrip, QuickView, TRIGGER_HINT } from './queue-parts'

const PAGE_SIZE = 25
const nf = new Intl.NumberFormat('vi-VN')

const SORT_LABEL: Record<SortKey, string> = {
  priority: 'Gấp nhất trước',
  slack: 'Hạn gần nhất',
  need: 'Cần vốn nhiều nhất',
  firstNeg: 'Thiếu tiền sớm nhất',
}
const PRIORITY_LABEL: Record<PriorityFilter, string> = { all: 'Mọi mức ưu tiên', P1: 'Gấp', P2: 'Cần sớm', P3: 'Chưa gấp, tư vấn không vay', none: 'Chưa cần vốn' }
const SCOPE_LABEL: Record<ScopeFilter, string> = { all: 'Mọi phạm vi', m: 'Nhiều ngân hàng', v: 'VPBank' }
const SEGMENT_LABEL: Record<SegmentFilter, string> = { all: 'Mọi loại khách', hkd: 'Hộ kinh doanh', sme: 'Doanh nghiệp' }

/* ---------------- presets <-> filters ---------------- */

function toPresetFilters(f: QueueFilters): QueuePreset['filters'] {
  return { priority: f.priority, scope: f.scope, segment: f.segment, triggers: [...f.triggers], nonCreditOnly: f.nonCreditOnly, sort: f.sort }
}

function fromPreset(p: QueuePreset): QueueFilters {
  const f = p.filters
  const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback)
  const triggers = Array.isArray(f.triggers) ? TRIGGER_CODES.filter((c) => (f.triggers as readonly string[]).includes(c)) : []
  return {
    search: p.query,
    priority: pick<PriorityFilter>(f.priority, ['all', 'P1', 'P2', 'P3', 'none'], 'all'),
    scope: pick<ScopeFilter>(f.scope, ['all', 'm', 'v'], 'all'),
    segment: pick<SegmentFilter>(f.segment, ['all', 'hkd', 'sme'], 'all'),
    triggers,
    nonCreditOnly: f.nonCreditOnly === true,
    book: 'mine',
    sort: pick<SortKey>(f.sort, ['priority', 'slack', 'need', 'firstNeg'], 'priority'),
  }
}

function csvCell(v: string): string {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

function exportCsv(rows: readonly QueueRow[]) {
  const head = ['ma_ho_so', 'token', 'nganh', 'uu_tien', 'pham_vi', 'trigger', 'con_lai_ngay', 'nhu_cau_N_vnd', 'tuan_am_dau', 'ngay_toi_han']
  const lines = rows.map((r) =>
    [r.id, r.token, r.industry, r.priority ?? 'Ổn định', r.scope === 'v' ? 'VPBank' : 'Nhiều ngân hàng', r.triggers.join('|'), r.slackDays === null ? '' : String(r.slackDays), String(Math.round(r.need)), r.firstNegWeek === null ? '' : String(r.firstNegWeek), r.criticalDate ?? '']
      .map(csvCell)
      .join(','),
  )
  const url = URL.createObjectURL(new Blob([`\uFEFF${[head.join(','), ...lines].join('\n')}`], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `capmate-hang-doi-${rows.length}-ho-so.csv`
  a.click()
  URL.revokeObjectURL(url)
  toast.success('Đã xuất CSV', `${nf.format(rows.length)} hồ sơ (token đã che).`)
}

/* ---------------- toolbar pieces ---------------- */

function TriggerPicker({ value, onChange }: { value: readonly TriggerCode[]; onChange: (v: TriggerCode[]) => void }) {
  const toggle = (c: TriggerCode) => onChange(value.includes(c) ? value.filter((x) => x !== c) : [...value, c])
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" aria-label="Lọc theo lý do cảnh báo">
          <ListFilter aria-hidden /> Lý do{value.length > 0 ? ` (${value.length})` : ''}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-2 p-3">
        <p className="text-xs font-medium text-fg-muted">Chọn một hoặc nhiều lý do</p>
        <div role="group" aria-label="Lý do cảnh báo" className="grid grid-cols-2 gap-1.5">
          {TRIGGER_CODES.map((code) => {
            const on = value.includes(code)
            return (
              <button
                key={code}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(code)}
                className={cn(
                  'flex items-center gap-2 rounded-input border px-2 py-1.5 text-left text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  on ? 'border-accent bg-accent-soft text-accent-soft-fg' : 'border-border-strong bg-surface-raised text-fg hover:bg-surface-sunken',
                )}
              >
                <span className="font-mono font-semibold">{code}</span>
                <span className="truncate">{TRIGGER_HINT[code]}</span>
              </button>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}

interface PresetMenuProps {
  presets: readonly QueuePreset[]
  canSave: boolean
  onApply: (p: QueuePreset) => void
  onSave: () => void
  onDelete: (p: QueuePreset) => void
}

function PresetMenu({ presets, canSave, onApply, onSave, onDelete }: PresetMenuProps) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm">
          <Bookmark aria-hidden /> Bộ lọc đã lưu{presets.length > 0 ? ` (${presets.length})` : ''}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-2 p-3">
        {presets.length === 0 ? (
          <p className="text-sm text-fg-muted">Chưa có bộ lọc nào. Chọn bộ lọc mong muốn rồi lưu lại để dùng nhanh lần sau.</p>
        ) : (
          <ul className="space-y-1" aria-label="Bộ lọc đã lưu">
            {presets.map((p) => (
              <li key={p.id} className="flex items-center gap-1">
                <Button variant="ghost" size="sm" className="min-w-0 flex-1 justify-start" onClick={() => onApply(p)}>
                  <span className="truncate">{p.name}</span>
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label={`Xoá bộ lọc ${p.name}`} onClick={() => onDelete(p)}>
                  <Trash2 aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <Button variant="accent" size="sm" className="w-full" onClick={onSave} disabled={!canSave}>
          Lưu bộ lọc hiện tại
        </Button>
        {!canSave ? <p className="text-2xs text-fg-muted">Hãy chọn ít nhất một bộ lọc hoặc từ khoá trước khi lưu.</p> : null}
      </PopoverContent>
    </Popover>
  )
}

/* ---------------- page ---------------- */

function QueueSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Đang tải danh sách ưu tiên">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-card" />
        ))}
      </div>
      <Skeleton className="h-12 rounded-card" />
      <Skeleton className="h-96 rounded-card" />
    </div>
  )
}

function QueueLoaded({ data }: { data: Portfolio }) {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const appendAudit = useAuditStore((s) => s.append)
  const { permissions } = usePermissions()
  const byCase = useCaseStore((s) => s.byCase)
  const intakes = useCaseStore((s) => s.intakes)
  const presets = usePrefsStore((s) => s.queuePresets)

  const consents = useConsentStore((s) => s.byCase)
  const scope = useMemo(() => scanScope(data, consents), [data, consents])
  const initial = useMemo(() => runScan(scope.allowed), [scope])
  const [rescan, setRescan] = useState<{ source: ScanScope; result: ScanResult } | null>(null)
  const scan = rescan && rescan.source === scope ? rescan.result : initial
  const [filters, setFilters] = useState<QueueFilters>(() => filtersFromParams(params))
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [quick, setQuick] = useState<QueueRow | null>(null)
  const [saveOpen, setSaveOpen] = useState(false)
  const [presetName, setPresetName] = useState('')
  const [presetToDelete, setPresetToDelete] = useState<QueuePreset | null>(null)

  const inPipeline = useMemo(() => pipelineIndex(byCase, intakes), [byCase, intakes])
  const { book } = scope
  const mineCount = useMemo(() => scan.rows.filter((r) => book.has(r.id)).length, [scan, book])
  const filtered = useMemo(() => applyFilters(scan.rows, filters, book), [scan, filters, book])
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, pages - 1)
  const visible = useMemo(() => filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE), [filtered, safePage])

  const activeCount =
    (filters.priority !== 'all' ? 1 : 0) + (filters.scope !== 'all' ? 1 : 0) + (filters.segment !== 'all' ? 1 : 0) + (filters.triggers.length > 0 ? 1 : 0) + (filters.nonCreditOnly ? 1 : 0)

  const patch = useCallback((p: Partial<QueueFilters>) => {
    setFilters((f) => ({ ...f, ...p }))
    setPage(0)
  }, [])
  const reset = useCallback(() => {
    setFilters(INITIAL_FILTERS)
    setPage(0)
  }, [])

  /* selection */
  const toggleOne = (id: string) =>
    setSelected((s) => {
      const next = new Set(s)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const togglePage = (checked: boolean) =>
    setSelected((s) => {
      const next = new Set(s)
      for (const r of visible) {
        if (checked) next.add(r.id)
        else next.delete(r.id)
      }
      return next
    })
  const selectedRows = useMemo(() => scan.rows.filter((r) => selected.has(r.id)), [scan, selected])

  /* pipeline */
  const addReason = permissions.canManageCases ? null : 'Vai trò của bạn chỉ xem danh sách ưu tiên, không có quyền đưa hồ sơ vào theo dõi.'
  const addToPipeline = (rows: readonly QueueRow[]) => {
    if (!permissions.canManageCases) return
    let added = 0
    let existing = 0
    let noNeed = 0
    for (const r of rows) {
      if (inPipeline.has(r.id)) {
        existing += 1
        continue
      }
      if (r.need <= 0) {
        noNeed += 1
        continue
      }
      const res = useCaseStore.getState().createIntake({
        businessToken: r.token,
        scope: r.scope,
        segment: r.hkd ? 'hkd' : 'sme',
        industry: r.industry,
        needEstimateVnd: Math.round(r.need),
        dueDate: r.criticalDate ?? addDaysIso(r.slackDays ?? 14),
        note: queueSourceNote(r.id),
      })
      if (res.ok) added += 1
    }
    const extra = [existing > 0 ? `${existing} hồ sơ đã được theo dõi` : '', noNeed > 0 ? `${noNeed} hồ sơ chưa cần vốn nên bỏ qua` : ''].filter(Boolean).join('; ')
    if (added > 0) {
      toast.success(`Đã đưa ${added} hồ sơ vào theo dõi`, extra || 'Mở Tiến độ hồ sơ để phân công và theo dõi.')
      setSelected(new Set())
    } else {
      toast.warning('Không có hồ sơ nào được thêm', extra || 'Hãy chọn ít nhất một hồ sơ.')
    }
  }

  const openCase = (id: string) => navigate(`/app/cases/${id}`, { state: { from: '/app/queue' } })

  /* presets */
  const applyPreset = (p: QueuePreset) => {
    setFilters(fromPreset(p))
    setPage(0)
    toast.info('Đã áp dụng bộ lọc', p.name)
  }
  const savePreset = () => {
    const name = presetName.trim()
    if (name.length < 2) return
    usePrefsStore.getState().addPreset(name, filters.search, toPresetFilters(filters))
    setSaveOpen(false)
    setPresetName('')
    toast.success('Đã lưu bộ lọc', name)
  }
  const confirmDeletePreset = () => {
    if (!presetToDelete) return
    usePrefsStore.getState().removePreset(presetToDelete.id)
    toast.success('Đã xoá bộ lọc', presetToDelete.name)
    setPresetToDelete(null)
  }

  /* rescan */
  const rerun = useCallback(() => {
    const result = runScan(scope.allowed)
    setRescan({ source: scope, result })
    const p = { P1: 0, P2: 0, P3: 0 }
    let nonCredit = 0
    for (const r of result.rows) {
      if (r.priority) p[r.priority] += 1
      if (r.nonCredit) nonCredit += 1
    }
    appendAudit({
      actor: 'rm:RM_0412',
      actorKind: 'rm',
      action: 'TRIAGE_SCAN',
      caseId: null,
      businessToken: null,
      detail: `RM chạy lại quét ${nf.format(result.rows.length)} hồ sơ trong ${result.ms} ms; P1 ${p.P1}, P2 ${p.P2}, P3 ${p.P3}; ${nonCredit} hồ sơ chỉ không cần vay`,
      traceId: newTraceId(),
      consentVersion: null,
    })
    toast.success('Đã chạy lại quét 06:00', `${nf.format(result.rows.length)} hồ sơ trong ${result.ms} ms. Đã ghi vào nhật ký.`)
  }, [scope, appendAudit])

  const rescanHandled = useRef(false)
  const wantsRescan = params.get('rescan') === '1'
  useEffect(() => {
    if (!wantsRescan || rescanHandled.current) return
    rescanHandled.current = true
    rerun()
    setParams(
      (p) => {
        const next = new URLSearchParams(p)
        next.delete('rescan')
        return next
      },
      { replace: true },
    )
  }, [wantsRescan, rerun, setParams])

  const chips: { key: string; label: string; clear: () => void }[] = []
  if (filters.priority !== 'all') chips.push({ key: 'priority', label: `Ưu tiên: ${PRIORITY_LABEL[filters.priority]}`, clear: () => patch({ priority: 'all' }) })
  if (filters.scope !== 'all') chips.push({ key: 'scope', label: `Phạm vi: ${SCOPE_LABEL[filters.scope]}`, clear: () => patch({ scope: 'all' }) })
  if (filters.segment !== 'all') chips.push({ key: 'segment', label: `Nhóm: ${SEGMENT_LABEL[filters.segment]}`, clear: () => patch({ segment: 'all' }) })
  if (filters.triggers.length > 0) chips.push({ key: 'triggers', label: `Lý do: ${filters.triggers.map((t) => TRIGGER_HINT[t]).join(', ')}`, clear: () => patch({ triggers: [] }) })
  if (filters.nonCreditOnly) chips.push({ key: 'nc', label: 'Chỉ tư vấn, không vay', clear: () => patch({ nonCreditOnly: false }) })

  const from = filtered.length === 0 ? 0 : safePage * PAGE_SIZE + 1
  const to = Math.min(filtered.length, (safePage + 1) * PAGE_SIZE)
  const selection = { selected, onToggle: toggleOne, onTogglePage: togglePage, inPipeline }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Quét lúc 06:00 mỗi sáng · Mô phỏng"
        title="Danh sách ưu tiên"
        description={`Phạm vi quét ngày ${formatDate(data.asof)}: ${nf.format(scope.vpbank + scope.market)} hồ sơ, gồm ${nf.format(scope.vpbank)} khách VPBank và ${nf.format(scope.market)} khách thị trường bạn đã nhận.${scope.waiting.length > 0 ? ` ${scope.waiting.length} khách chưa chia sẻ dữ liệu nên không được phân tích.` : ''} Danh sách xếp theo mức gấp, bằng quy tắc cố định.`}
        actions={
          <WhyDisabled reason={permissions.canTriage ? null : 'Vai trò của bạn không có quyền chạy lại quét.'}>
            <Button variant="accent" onClick={rerun} disabled={!permissions.canTriage}>
              <Play aria-hidden /> Quét lại
            </Button>
          </WhyDisabled>
        }
      />
      <KpiStrip rows={scan.rows} />
      <DemoRow data={data} rows={scan.rows} />

      <section aria-labelledby="list-heading" className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="list-heading" className="mr-auto text-xl font-bold tracking-tight">
            Danh sách hồ sơ
          </h2>
          <div role="group" aria-label="Phạm vi danh sách" className="inline-flex rounded-input border border-border-subtle bg-surface-raised p-1">
            {(['mine', 'all'] as const).map((b) => (
              <button
                key={b}
                type="button"
                aria-pressed={filters.book === b}
                onClick={() => patch({ book: b })}
                className={cn('h-8 rounded-md px-3 text-sm font-medium transition-colors', filters.book === b ? 'bg-fg text-canvas' : 'text-fg-muted hover:text-fg')}
              >
                {b === 'mine' ? `Khách của tôi · ${nf.format(mineCount)}` : `Cả phạm vi quét · ${nf.format(scan.rows.length)}`}
              </button>
            ))}
          </div>
        </div>
        {filters.book === 'all' ? <p className="text-xs text-fg-muted">Bản demo giả định các khách VPBank ngoài sổ của bạn đã đồng ý chia sẻ dữ liệu (giả định A02).</p> : null}
        <DataToolbar
          searchValue={filters.search}
          onSearchChange={(v) => patch({ search: v })}
          searchPlaceholder="Tên, mã hồ sơ hoặc ngành"
          searchLabel="Tìm theo tên, mã hồ sơ hoặc ngành"
          activeFilterCount={activeCount}
          onClearFilters={reset}
          resultSummary={`${nf.format(filtered.length)} / ${nf.format(filters.book === 'mine' ? mineCount : scan.rows.length)} hồ sơ${isDefaultFilters(filters) ? '' : ' (đang lọc)'}${selected.size > 0 ? `, đã chọn ${nf.format(selected.size)}` : ''}`}
          filters={
            <>
              <Select value={filters.priority} onValueChange={(v) => patch({ priority: v as PriorityFilter })}>
                <SelectTrigger aria-label="Lọc theo mức ưu tiên" className="w-56">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(PRIORITY_LABEL) as PriorityFilter[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {PRIORITY_LABEL[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filters.scope} onValueChange={(v) => patch({ scope: v as ScopeFilter })}>
                <SelectTrigger aria-label="Lọc theo phạm vi sản phẩm" className="w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(SCOPE_LABEL) as ScopeFilter[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {SCOPE_LABEL[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filters.segment} onValueChange={(v) => patch({ segment: v as SegmentFilter })}>
                <SelectTrigger aria-label="Lọc theo nhóm khách hàng" className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(SEGMENT_LABEL) as SegmentFilter[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {SEGMENT_LABEL[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <TriggerPicker value={filters.triggers} onChange={(v) => patch({ triggers: v })} />
              <Button variant={filters.nonCreditOnly ? 'primary' : 'outline'} size="sm" aria-pressed={filters.nonCreditOnly} onClick={() => patch({ nonCreditOnly: !filters.nonCreditOnly })}>
                Chỉ tư vấn, không vay
              </Button>
              <Select value={filters.sort} onValueChange={(v) => patch({ sort: v as SortKey })}>
                <SelectTrigger aria-label="Sắp xếp" className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(SORT_LABEL) as SortKey[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {SORT_LABEL[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          }
          actions={
            <>
              <PresetMenu presets={presets} canSave={!isDefaultFilters(filters)} onApply={applyPreset} onSave={() => setSaveOpen(true)} onDelete={setPresetToDelete} />
              <Button variant="outline" size="sm" disabled={filtered.length === 0} onClick={() => exportCsv(filtered)}>
                <Download aria-hidden /> Xuất CSV
              </Button>
            </>
          }
        />

        {chips.length > 0 ? (
          <ul className="flex flex-wrap gap-2" aria-label="Bộ lọc đang áp dụng">
            {chips.map((c) => (
              <li key={c.key}>
                <button
                  type="button"
                  onClick={c.clear}
                  aria-label={`Bỏ bộ lọc ${c.label}`}
                  className="inline-flex items-center gap-1 rounded-badge bg-accent-soft px-2 py-1 text-xs font-medium text-accent-soft-fg transition-colors hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {c.label} <X aria-hidden className="size-3" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {selected.size > 0 ? (
          <div role="region" aria-label="Thao tác hàng loạt" className="flex flex-wrap items-center gap-2 rounded-card border border-accent bg-accent-soft p-3">
            <span className="text-sm font-semibold text-accent-soft-fg tabular-nums">Đã chọn {nf.format(selected.size)} hồ sơ</span>
            <span className="ml-auto flex flex-wrap items-center gap-2">
              <WhyDisabled reason={addReason}>
                <Button size="sm" variant="accent" disabled={!permissions.canManageCases} onClick={() => addToPipeline(selectedRows)}>
                  <KanbanSquare aria-hidden /> Đưa vào theo dõi
                </Button>
              </WhyDisabled>
              <Button size="sm" variant="outline" onClick={() => exportCsv(selectedRows)}>
                <Download aria-hidden /> Xuất CSV
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                Bỏ chọn
              </Button>
            </span>
          </div>
        ) : null}

        {filtered.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="Không có hồ sơ phù hợp"
            description="Không hồ sơ nào khớp với bộ lọc hiện tại. Xoá bộ lọc để xem toàn bộ danh sách ưu tiên."
            actionLabel="Xoá bộ lọc"
            onAction={reset}
          />
        ) : (
          <>
            <CaseTable rows={visible} onOpen={setQuick} selection={selection} />
            <CaseCards rows={visible} onOpen={setQuick} selection={selection} />
            <nav aria-label="Phân trang" className="flex items-center justify-between gap-3 text-sm">
              <p className="text-fg-muted tabular-nums" aria-live="polite">
                {from}-{to} / {nf.format(filtered.length)} hồ sơ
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
          </>
        )}
      </section>

      <QuickView
        row={quick}
        data={data}
        pipelineCaseId={quick ? inPipeline.get(quick.id) : undefined}
        canAdd={permissions.canManageCases}
        addReason={addReason}
        onClose={() => setQuick(null)}
        onOpenCase={openCase}
        onAdd={(r) => addToPipeline([r])}
        onOpenPipeline={(id) => navigate(`/app/pipeline?case=${encodeURIComponent(id)}`)}
      />

      <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
        <DialogContent>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              savePreset()
            }}
            className="space-y-4"
          >
            <DialogHeader>
              <DialogTitle>Lưu bộ lọc hiện tại</DialogTitle>
              <DialogDescription>Đặt tên để áp dụng lại bằng một lần bấm.</DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="preset-name">Tên bộ lọc</Label>
              <Input id="preset-name" value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder="Ví dụ: P1 thị trường" maxLength={60} autoFocus />
              {presetName.trim().length > 0 && presetName.trim().length < 2 ? <p role="alert" className="text-xs text-danger">Tên cần ít nhất 2 ký tự.</p> : null}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSaveOpen(false)}>
                Huỷ
              </Button>
              <Button type="submit" variant="accent" disabled={presetName.trim().length < 2}>
                Lưu bộ lọc
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={presetToDelete !== null}
        onOpenChange={(o) => !o && setPresetToDelete(null)}
        title="Xoá bộ lọc đã lưu?"
        description={presetToDelete ? `Bộ lọc “${presetToDelete.name}” sẽ bị xoá khỏi máy này.` : undefined}
        confirmLabel="Xoá bộ lọc"
        destructive
        onConfirm={confirmDeletePreset}
      />
    </div>
  )
}

export function QueuePage() {
  const state = usePortfolio()
  if (state.status === 'loading') {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Quét lúc 06:00 mỗi sáng" title="Danh sách ưu tiên" description="Đang tải dữ liệu." />
        <QueueSkeleton />
      </div>
    )
  }
  if (state.status === 'error') {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Quét lúc 06:00 mỗi sáng" title="Danh sách ưu tiên" />
        <ErrorState title="Không thể tải danh sách ưu tiên" description={state.message} onRetry={state.retry} />
      </div>
    )
  }
  return <QueueLoaded data={state.data} />
}
