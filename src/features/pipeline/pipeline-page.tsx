import { useCallback, useMemo, useState, type DragEvent, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { ChevronsLeftRight, Plus, SearchX } from 'lucide-react'
import { DataToolbar, PageHeader } from '@/components/shared'
import { Button, EmptyState, ErrorState, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Skeleton, toast } from '@/components/ui'
import type { Portfolio } from '@/data/types'
import { WhyDisabled } from '@/features/case/why-disabled'
import { usePermissions } from '@/hooks/usePermissions'
import { usePortfolio } from '@/hooks/usePortfolio'
import { cn } from '@/lib/utils'
import { CASE_STATE_LABELS, useCaseStore, type CaseState } from '@/store/caseStore'
import { useConsentStore } from '@/store/consentStore'
import {
  BOARD_COLUMNS,
  CLOSED_COLUMN,
  INTERNAL_ASSIGNEES,
  buildCards,
  type PipelineCardData,
  type PipelineColumn,
} from './pipeline-model'
import { CaseSheet, PipelineCard, ReturnDialog } from './pipeline-parts'
import { IntakeWizard } from './pipeline-wizard'

const ALL = '__all__'
const NONE = '__none__'

interface BoardFilters {
  search: string
  assignee: string
  priority: string
}
const INITIAL: BoardFilters = { search: '', assignee: ALL, priority: ALL }

function matches(c: PipelineCardData, f: BoardFilters): boolean {
  const q = f.search.trim().toLowerCase()
  if (q && !(c.token.toLowerCase().includes(q) || c.caseId.toLowerCase().includes(q) || c.subtitle.toLowerCase().includes(q))) return false
  if (f.assignee === NONE ? c.assignee !== null : f.assignee !== ALL && c.assignee !== f.assignee) return false
  if (f.priority === 'none' ? c.priority !== null : f.priority !== ALL && c.priority !== f.priority) return false
  return true
}

function BoardSkeleton() {
  return (
    <div className="flex gap-3 overflow-hidden" aria-busy="true" aria-label="Đang tải tiến độ hồ sơ">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="w-60 shrink-0 space-y-3">
          <Skeleton className="h-8 rounded-input" />
          <Skeleton className="h-36 rounded-card" />
          <Skeleton className="h-36 rounded-card" />
        </div>
      ))}
    </div>
  )
}

interface ColumnProps {
  column: PipelineColumn
  cards: readonly PipelineCardData[]
  dropTarget: CaseState | null
  collapsed?: boolean
  onToggle?: () => void
  renderCard: (c: PipelineCardData) => ReactNode
  onDropCase: (caseId: string, to: CaseState) => void
}

function Column({ column, cards, dropTarget, collapsed, onToggle, renderCard, onDropCase }: ColumnProps) {
  const [over, setOver] = useState(false)
  const droppable = dropTarget !== null
  const headingId = `col-${column.id}`

  if (collapsed)
    return (
      <section aria-labelledby={headingId} className="w-48 shrink-0 snap-start rounded-card border border-dashed border-border-strong bg-surface p-3">
        <h2 id={headingId} className="text-sm font-semibold">
          {column.title}
        </h2>
        <p className="mt-1 font-figure text-2xl font-semibold tabular-nums">{cards.length}</p>
        <Button variant="outline" size="sm" className="mt-2 w-full" onClick={onToggle} aria-expanded={false}>
          <ChevronsLeftRight aria-hidden /> Mở rộng
        </Button>
      </section>
    )

  return (
    <section
      aria-labelledby={headingId}
      onDragOver={(e: DragEvent<HTMLElement>) => {
        if (!droppable) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e: DragEvent<HTMLElement>) => {
        setOver(false)
        if (!droppable || dropTarget === null) return
        e.preventDefault()
        const id = e.dataTransfer.getData('text/plain')
        if (id) onDropCase(id, dropTarget)
      }}
      className={cn('flex w-60 shrink-0 snap-start flex-col self-start rounded-card border bg-surface p-2 transition-colors', over ? 'border-accent bg-accent-soft' : 'border-border-subtle')}
    >
      <header className="flex items-center justify-between gap-2 px-1 pb-2 pt-1">
        <h2 id={headingId} className="text-sm font-semibold tracking-tight">
          {column.title}
        </h2>
        <span className="flex items-center gap-1">
          <span className="rounded-badge bg-surface-sunken px-2 py-0.5 font-figure text-xs font-semibold tabular-nums" aria-label={`${cards.length} hồ sơ`}>
            {cards.length}
          </span>
          {onToggle ? (
            <Button variant="ghost" size="sm" onClick={onToggle} aria-expanded aria-label="Thu gọn cột">
              Thu gọn
            </Button>
          ) : null}
        </span>
      </header>
      {cards.length === 0 ? (
        <p className="rounded-input border border-dashed border-border px-3 py-4 text-center text-xs text-fg-subtle">Chưa có hồ sơ</p>
      ) : (
        <ul className="space-y-2" aria-label={column.title}>
          {cards.map(renderCard)}
        </ul>
      )}
    </section>
  )
}

function PipelineLoaded({ data }: { data: Portfolio }) {
  const [params, setParams] = useSearchParams()
  const { permissions, config } = usePermissions()
  const roleName = config?.shortLabel ?? 'Vai trò này'
  const byCase = useCaseStore((s) => s.byCase)
  const intakes = useCaseStore((s) => s.intakes)
  const consents = useConsentStore((s) => s.byCase)
  const [filters, setFilters] = useState<BoardFilters>(INITIAL)
  const [closedOpen, setClosedOpen] = useState(false)
  const [returning, setReturning] = useState<PipelineCardData | null>(null)

  const cards = useMemo(() => buildCards(byCase, intakes, data, consents), [byCase, intakes, data, consents])
  const filtered = useMemo(() => cards.filter((c) => matches(c, filters)), [cards, filters])
  const activeCount = (filters.assignee !== ALL ? 1 : 0) + (filters.priority !== ALL ? 1 : 0)
  const isFiltered = activeCount > 0 || filters.search !== ''

  const selectedId = params.get('case')
  const selectedCard = useMemo(() => cards.find((c) => c.caseId === selectedId) ?? null, [cards, selectedId])
  const wizardOpen = params.get('new') === '1'

  const setParam = useCallback(
    (key: string, value: string | null) =>
      setParams(
        (p) => {
          const next = new URLSearchParams(p)
          if (value === null) next.delete(key)
          else next.set(key, value)
          return next
        },
        { replace: true },
      ),
    [setParams],
  )

  const move = useCallback((card: PipelineCardData, to: CaseState) => {
    if (to === 'RETURNED') {
      setReturning(card)
      return
    }
    const res = useCaseStore.getState().moveTo(card.caseId, to)
    if (res.ok) toast.success(`Đã chuyển ${card.token}`, `Trạng thái mới: ${CASE_STATE_LABELS[to]}.`)
    else toast.error('Không chuyển được hồ sơ', res.reason)
  }, [])

  const dropCase = useCallback(
    (caseId: string, to: CaseState) => {
      const card = cards.find((c) => c.caseId === caseId)
      if (!card || card.state === to) return
      if (!permissions.canManageCases) {
        toast.error('Không chuyển được hồ sơ', `${roleName} chỉ xem tiến độ hồ sơ.`)
        return
      }
      move(card, to)
    },
    [cards, move, permissions.canManageCases, roleName],
  )

  const confirmReturn = (card: PipelineCardData, reason: string) => {
    useCaseStore.getState().returnCase(card.caseId, reason)
    setReturning(null)
    toast.success('Đã trả lại để làm rõ', `${card.token}: lý do đã ghi vào nhật ký.`)
  }

  const colCards = (col: PipelineColumn) => filtered.filter((c) => col.states.includes(c.state))
  const renderCard = (c: PipelineCardData) => (
    <PipelineCard key={c.caseId} card={c} perms={permissions} roleName={roleName} onOpen={(x) => setParam('case', x.caseId)} onMove={move} />
  )

  const assignees = [...new Set([...INTERNAL_ASSIGNEES, ...cards.flatMap((c) => (c.assignee ? [c.assignee] : []))])]
  const createReason = permissions.canManageCases ? null : `${roleName} chỉ xem tiến độ hồ sơ, không có quyền tạo hồ sơ.`

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Theo dõi hồ sơ"
        title="Tiến độ hồ sơ"
        description="Theo dõi từng hồ sơ từ lúc phát hiện đến khi gửi khách hàng. Dùng menu trên thẻ hoặc kéo thả để chuyển trạng thái."
        actions={
          <WhyDisabled reason={createReason}>
            <Button variant="accent" disabled={!permissions.canManageCases} onClick={() => setParam('new', '1')}>
              <Plus aria-hidden /> Tạo hồ sơ
            </Button>
          </WhyDisabled>
        }
      />

      <DataToolbar
        searchValue={filters.search}
        onSearchChange={(v) => setFilters((f) => ({ ...f, search: v }))}
        searchPlaceholder="Tên, mã hồ sơ hoặc ngành"
        searchLabel="Tìm hồ sơ đang theo dõi"
        activeFilterCount={activeCount}
        onClearFilters={() => setFilters(INITIAL)}
        resultSummary={`${filtered.length} / ${cards.length} hồ sơ${isFiltered ? ' (đang lọc)' : ''}`}
        filters={
          <>
            <Select value={filters.assignee} onValueChange={(v) => setFilters((f) => ({ ...f, assignee: v }))}>
              <SelectTrigger aria-label="Lọc theo người phụ trách" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Mọi người phụ trách</SelectItem>
                <SelectItem value={NONE}>Chưa giao</SelectItem>
                {assignees.map((n) => (
                  <SelectItem key={n} value={n}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filters.priority} onValueChange={(v) => setFilters((f) => ({ ...f, priority: v }))}>
              <SelectTrigger aria-label="Lọc theo mức ưu tiên" className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Mọi mức ưu tiên</SelectItem>
                <SelectItem value="P1">P1</SelectItem>
                <SelectItem value="P2">P2</SelectItem>
                <SelectItem value="P3">P3, gồm khách chỉ tư vấn không vay</SelectItem>
                <SelectItem value="none">Theo dõi</SelectItem>
              </SelectContent>
            </Select>
          </>
        }
      />

      {cards.length === 0 ? (
        <EmptyState
          title="Chưa theo dõi hồ sơ nào"
          description="Tạo hồ sơ thủ công hoặc chọn hồ sơ từ danh sách ưu tiên rồi đưa vào theo dõi."
          actionLabel={permissions.canManageCases ? 'Tạo hồ sơ' : undefined}
          onAction={permissions.canManageCases ? () => setParam('new', '1') : undefined}
        />
      ) : filtered.length === 0 ? (
        <EmptyState icon={SearchX} title="Không có hồ sơ phù hợp" description="Không hồ sơ nào khớp bộ lọc hiện tại." actionLabel="Xoá bộ lọc" onAction={() => setFilters(INITIAL)} />
      ) : (
        <div className="-mx-4 flex snap-x items-start gap-3 overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0" role="group" aria-label="Bảng tiến độ theo trạng thái">
          {BOARD_COLUMNS.map((col) => (
            <Column key={col.id} column={col} cards={colCards(col)} dropTarget={col.states[0] ?? null} renderCard={renderCard} onDropCase={dropCase} />
          ))}
          <Column
            column={CLOSED_COLUMN}
            cards={colCards(CLOSED_COLUMN)}
            dropTarget={null}
            collapsed={!closedOpen}
            onToggle={() => setClosedOpen((o) => !o)}
            renderCard={renderCard}
            onDropCase={dropCase}
          />
        </div>
      )}

      <CaseSheet
        card={selectedCard}
        intake={selectedCard ? intakes[selectedCard.caseId] : undefined}
        perms={permissions}
        roleName={roleName}
        onClose={() => setParam('case', null)}
        onMove={move}
      />
      <ReturnDialog card={returning} onClose={() => setReturning(null)} onConfirm={confirmReturn} />
      <IntakeWizard
        open={wizardOpen && permissions.canManageCases}
        onOpenChange={(o) => setParam('new', o ? '1' : null)}
        onCreated={(id) =>
          setParams(
            (p) => {
              const next = new URLSearchParams(p)
              next.delete('new')
              next.set('case', id)
              return next
            },
            { replace: true },
          )
        }
      />
    </div>
  )
}

export function PipelinePage() {
  const portfolio = usePortfolio()
  if (portfolio.status === 'loading')
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Theo dõi hồ sơ" title="Tiến độ hồ sơ" description="Đang tải hồ sơ." />
        <BoardSkeleton />
      </div>
    )
  if (portfolio.status === 'error')
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Theo dõi hồ sơ" title="Tiến độ hồ sơ" />
        <ErrorState title="Không tải được tiến độ hồ sơ" description={portfolio.message} onRetry={portfolio.retry} />
      </div>
    )
  return <PipelineLoaded data={portfolio.data} />
}
