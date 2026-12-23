import { useState, type DragEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ArrowRightLeft, Clock, ExternalLink, MessageSquare, MoreHorizontal, Trash2, UserRound, Link2 } from 'lucide-react'
import { ConfirmDialog, FactChip, StatusBadge } from '@/components/shared'
import {
  Avatar,
  AvatarFallback,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Label,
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
  Textarea,
  initialsOf,
  toast,
} from '@/components/ui'
import type { RolePermissions } from '@/data/roles'
import { WhyDisabled } from '@/features/case/why-disabled'
import { formatDate, formatVnd } from '@/lib/format'
import { cn } from '@/lib/utils'
import { ALLOWED_TRANSITIONS, CASE_STATE_LABELS, useCaseStore, type CaseNote, type CaseState, type IntakeCase } from '@/store/caseStore'
import { INTERNAL_ASSIGNEES, daysUntil, queueSourceOf, type PipelineCardData } from './pipeline-model'

const NONE = '__none__'

/** Moves a role may make: staff who manage cases get every allowed transition, others only "return". */
export function allowedTargets(state: CaseState, perms: RolePermissions): readonly CaseState[] {
  const all = ALLOWED_TRANSITIONS[state]
  if (perms.canManageCases) return all
  if (perms.canReturnCase) return all.filter((s) => s === 'RETURNED')
  return []
}

export function moveBlockedReason(state: CaseState, perms: RolePermissions, roleName: string): string | null {
  if (allowedTargets(state, perms).length > 0) return null
  if (ALLOWED_TRANSITIONS[state].length === 0) return 'Hồ sơ đã đóng, không chuyển trạng thái được nữa.'
  return `${roleName} chỉ xem tiến độ hồ sơ, không có quyền chuyển trạng thái.`
}

export function AssigneeAvatar({ name }: { name: string | null }) {
  if (!name)
    return (
      <span title="Chưa giao" aria-label="Chưa giao" className="flex size-7 items-center justify-center rounded-full border border-dashed border-border-strong text-fg-muted">
        <UserRound aria-hidden className="size-3.5" />
      </span>
    )
  return (
    <Avatar size="sm" title={name} aria-label={`Phụ trách: ${name}`}>
      <AvatarFallback>{initialsOf(name)}</AvatarFallback>
    </Avatar>
  )
}

/* ---------------- move menu ---------------- */

export interface MoveMenuProps {
  card: PipelineCardData
  perms: RolePermissions
  roleName: string
  onMove: (card: PipelineCardData, to: CaseState) => void
  onOpen?: (card: PipelineCardData) => void
  children: ReactNode
}

export function MoveMenu({ card, perms, roleName, onMove, onOpen, children }: MoveMenuProps) {
  const targets = allowedTargets(card.state, perms)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {onOpen ? (
          <>
            <DropdownMenuItem onSelect={() => onOpen(card)}>
              <ExternalLink aria-hidden className="size-4" /> Xem chi tiết
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuLabel>Chuyển sang</DropdownMenuLabel>
        {targets.length === 0 ? (
          <p className="px-2 py-1.5 text-xs text-fg-muted">{moveBlockedReason(card.state, perms, roleName)}</p>
        ) : (
          targets.map((to) => (
            <DropdownMenuItem key={to} onSelect={() => onMove(card, to)}>
              <ArrowRightLeft aria-hidden className="size-4" /> {CASE_STATE_LABELS[to]}
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/* ---------------- board card ---------------- */

export interface PipelineCardProps {
  card: PipelineCardData
  perms: RolePermissions
  roleName: string
  onOpen: (card: PipelineCardData) => void
  onMove: (card: PipelineCardData, to: CaseState) => void
}

function dueLabel(due: string | null): { text: string; late: boolean } {
  if (!due) return { text: 'Chưa có hạn', late: false }
  const d = daysUntil(due)
  return { text: `${formatDate(due)} · ${d < 0 ? `quá ${-d} ngày` : d === 0 ? 'hôm nay' : `còn ${d} ngày`}`, late: d <= 3 }
}

export function PipelineCard({ card, perms, roleName, onOpen, onMove }: PipelineCardProps) {
  const due = dueLabel(card.due)
  const draggable = perms.canManageCases && ALLOWED_TRANSITIONS[card.state].length > 0
  const blocked = moveBlockedReason(card.state, perms, roleName)
  return (
    <li
      draggable={draggable}
      onDragStart={(e: DragEvent<HTMLLIElement>) => {
        e.dataTransfer.setData('text/plain', card.caseId)
        e.dataTransfer.effectAllowed = 'move'
      }}
      className="group relative rounded-card border border-border-subtle bg-surface-raised p-3 shadow-xs transition-colors hover:border-border-strong"
    >
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={() => onOpen(card)}
          className="min-w-0 flex-1 rounded-input text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          aria-label={`Mở chi tiết hồ sơ ${card.token}`}
        >
          <span className="block text-sm font-semibold">{card.token}</span>
          <span className="block truncate font-mono text-2xs text-fg-muted">{card.caseId}</span>
        </button>
        <WhyDisabled reason={blocked}>
          <MoveMenu card={card} perms={perms} roleName={roleName} onMove={onMove} onOpen={onOpen}>
            <Button variant="ghost" size="icon-sm" aria-label={`Thao tác hồ sơ ${card.token}`}>
              <MoreHorizontal aria-hidden />
            </Button>
          </MoveMenu>
        </WhyDisabled>
      </div>
      <p className="mt-1 truncate text-xs text-fg-muted" title={card.subtitle}>
        {card.subtitle}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {card.priority ? <StatusBadge kind="priority" value={card.priority} route={card.route} compact /> : <Badge variant="neutral">{card.need === null ? 'Chưa chia sẻ' : 'Ổn định'}</Badge>}
        {card.isIntake ? <Badge variant="outline">Nhập tay</Badge> : null}
      </div>
      <dl className="mt-2 space-y-1 text-xs">
        <div className="flex items-center justify-between gap-2">
          <dt className="text-fg-muted">Số vốn cần</dt>
          <dd className="flex items-center gap-1 font-figure tabular-nums">
            {card.need === null ? 'Chờ chia sẻ dữ liệu' : formatVnd(card.need, { compact: true })}
            {card.needFact ? <FactChip fact={card.needFact} className="px-1">
              <Link2 aria-hidden className="size-3" />
            </FactChip> : null}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="flex items-center gap-1 text-fg-muted">
            <Clock aria-hidden className="size-3" /> Hạn
          </dt>
          <dd className={cn('whitespace-nowrap font-figure text-2xs tabular-nums', due.late && 'font-semibold text-danger')}>{due.text}</dd>
        </div>
      </dl>
      <div className="mt-3 flex items-center justify-between border-t border-border-subtle pt-2">
        <AssigneeAvatar name={card.assignee} />
        <span className="flex items-center gap-1 text-xs text-fg-muted" title={`${card.notesCount} ghi chú`}>
          <MessageSquare aria-hidden className="size-3.5" />
          <span className="tabular-nums">{card.notesCount}</span>
          <span className="sr-only">ghi chú</span>
        </span>
      </div>
    </li>
  )
}

/* ---------------- return dialog ---------------- */

export function ReturnDialog({ card, onClose, onConfirm }: { card: PipelineCardData | null; onClose: () => void; onConfirm: (card: PipelineCardData, reason: string) => void }) {
  const [reason, setReason] = useState('')
  const valid = reason.trim().length >= 10
  const close = () => {
    setReason('')
    onClose()
  }
  return (
    <Dialog open={card !== null} onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (card && valid) {
              onConfirm(card, reason.trim())
              setReason('')
            }
          }}
          className="space-y-4"
        >
          <DialogHeader>
            <DialogTitle>Trả lại để làm rõ</DialogTitle>
            <DialogDescription>{card ? `Hồ sơ ${card.token} sẽ chuyển sang "Trả lại". Lý do được ghi vào nhật ký.` : null}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="return-reason">Lý do (tối thiểu 10 ký tự)</Label>
            <Textarea id="return-reason" value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-24" autoFocus />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              Huỷ
            </Button>
            <Button type="submit" variant="accent" disabled={!valid}>
              Trả lại hồ sơ
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/* ---------------- detail sheet ---------------- */

function ictText(ts: string): string {
  const [date = '', time = ''] = ts.split('T')
  const [y, m, d] = date.split('-')
  return `${d}/${m}/${y} ${time.slice(0, 5)}`
}

function Summary({ card, intake }: { card: PipelineCardData; intake: IntakeCase | undefined }) {
  const due = dueLabel(card.due)
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
      <div>
        <dt className="text-2xs text-fg-muted">Nhu cầu vốn</dt>
        <dd className="font-figure font-semibold tabular-nums">
          {card.need === null ? 'Chờ chia sẻ dữ liệu' : formatVnd(card.need, { compact: true })}
            {card.needFact ? <FactChip fact={card.needFact} className="px-1">
              <Link2 aria-hidden className="size-3" />
            </FactChip> : null}
        </dd>
      </div>
      <div>
        <dt className="text-2xs text-fg-muted">Hạn xử lý</dt>
        <dd className={cn('whitespace-nowrap font-figure text-2xs tabular-nums', due.late && 'font-semibold text-danger')}>{due.text}</dd>
      </div>
      <div>
        <dt className="text-2xs text-fg-muted">Ngành / nhóm</dt>
        <dd>{card.subtitle}</dd>
      </div>
      <div>
        <dt className="text-2xs text-fg-muted">Ưu tiên</dt>
        <dd>{card.priority ? <StatusBadge kind="priority" value={card.priority} route={card.route} /> : <Badge variant="neutral">{card.need === null ? 'Chưa chia sẻ' : 'Ổn định'}</Badge>}</dd>
      </div>
      {intake ? (
        <>
          <div>
            <dt className="text-2xs text-fg-muted">Phạm vi</dt>
            <dd>{intake.scope === 'v' ? 'VPBank' : 'Nhiều ngân hàng'}</dd>
          </div>
          <div>
            <dt className="text-2xs text-fg-muted">Tạo lúc</dt>
            <dd className="font-figure text-xs tabular-nums">{ictText(intake.createdAt)}</dd>
          </div>
          {intake.note ? (
            <div className="col-span-2">
              <dt className="text-2xs text-fg-muted">Ghi chú khi tạo</dt>
              <dd className="whitespace-pre-line">{intake.note}</dd>
            </div>
          ) : null}
        </>
      ) : null}
    </dl>
  )
}

export interface CaseSheetProps {
  card: PipelineCardData | null
  intake: IntakeCase | undefined
  perms: RolePermissions
  roleName: string
  onClose: () => void
  onMove: (card: PipelineCardData, to: CaseState) => void
}

export function CaseSheet({ card, intake, perms, roleName, onClose, onMove }: CaseSheetProps) {
  const [noteText, setNoteText] = useState('')
  const [noteToDelete, setNoteToDelete] = useState<CaseNote | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const manage = perms.canManageCases
  const manageReason = manage ? null : `${roleName} chỉ xem, không có quyền chỉnh sửa hồ sơ.`

  const assign = (v: string) => {
    if (!card) return
    const name = v === NONE ? null : v
    useCaseStore.getState().assign(card.caseId, name)
    toast.success(name ? 'Đã giao hồ sơ' : 'Đã bỏ phân công', name ? `${card.token} giao cho ${name}.` : card.token)
  }
  const addNote = () => {
    if (!card) return
    const note = useCaseStore.getState().addNote(card.caseId, noteText)
    if (note) {
      setNoteText('')
      toast.success('Đã thêm ghi chú', card.token)
    }
  }
  const removeNote = () => {
    if (!card || !noteToDelete) return
    useCaseStore.getState().removeNote(card.caseId, noteToDelete.id)
    setNoteToDelete(null)
    toast.success('Đã xoá ghi chú')
  }
  const deleteCase = () => {
    if (!card) return
    if (useCaseStore.getState().deleteIntake(card.caseId)) {
      toast.success('Đã xoá hồ sơ nhập tay', card.token)
      setConfirmDelete(false)
      onClose()
    } else toast.error('Không xoá được hồ sơ', 'Chỉ hồ sơ nhập tay mới xoá được.')
  }

  const source = intake ? queueSourceOf(intake) : null
  const assignees = card?.assignee && !INTERNAL_ASSIGNEES.includes(card.assignee) ? [card.assignee, ...INTERNAL_ASSIGNEES] : INTERNAL_ASSIGNEES
  const history = card ? [...card.record.history].reverse() : []
  const blocked = card ? moveBlockedReason(card.state, perms, roleName) : null

  return (
    <>
      <Sheet open={card !== null} onOpenChange={(o) => !o && onClose()}>
        <SheetContent className="w-[min(34rem,94vw)]">
          {card ? (
            <>
              <SheetHeader>
                <SheetTitle className="flex flex-wrap items-center gap-2">
                  <span>{card.token}</span>
                  <StatusBadge kind="state" value={card.state} />
                </SheetTitle>
                <SheetDescription>
                  <span className="font-mono">{card.caseId}</span> · {card.isIntake ? 'Hồ sơ nhập tay' : 'Hồ sơ từ danh sách ưu tiên'}
                </SheetDescription>
              </SheetHeader>

              <div className="min-h-0 flex-1 space-y-6 overflow-y-auto pr-1">
                <Summary card={card} intake={intake} />

                <div className="flex flex-wrap gap-2">
                  {!card.isIntake ? (
                    <Button asChild variant="accent" size="sm">
                      <Link to={`/app/cases/${card.caseId}`} state={{ from: '/app/pipeline' }}>
                        <ExternalLink aria-hidden /> Mở hồ sơ đầy đủ
                      </Link>
                    </Button>
                  ) : source ? (
                    <Button asChild variant="accent" size="sm">
                      <Link to={`/app/cases/${source}`} state={{ from: '/app/pipeline' }}>
                        <ExternalLink aria-hidden /> Mở phân tích {source}
                      </Link>
                    </Button>
                  ) : (
                    <p className="text-xs text-fg-muted">Hồ sơ nhập tay chưa có dữ liệu dòng tiền để phân tích. Thông tin trên là bản tóm tắt khi tạo.</p>
                  )}
                  <WhyDisabled reason={blocked}>
                    <MoveMenu card={card} perms={perms} roleName={roleName} onMove={onMove}>
                      <Button variant="outline" size="sm" disabled={blocked !== null}>
                        <ArrowRightLeft aria-hidden /> Chuyển trạng thái
                      </Button>
                    </MoveMenu>
                  </WhyDisabled>
                </div>

                <section aria-labelledby="sheet-assign" className="space-y-2">
                  <h3 id="sheet-assign" className="text-sm font-semibold">
                    Phụ trách
                  </h3>
                  <WhyDisabled reason={manageReason}>
                    <Select value={card.assignee ?? NONE} onValueChange={assign} disabled={!manage}>
                      <SelectTrigger aria-labelledby="sheet-assign" className="w-full sm:w-72">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>Chưa giao</SelectItem>
                        {assignees.map((n) => (
                          <SelectItem key={n} value={n}>
                            {n}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </WhyDisabled>
                </section>

                <section aria-labelledby="sheet-history" className="space-y-2">
                  <h3 id="sheet-history" className="text-sm font-semibold">
                    Lịch sử trạng thái
                  </h3>
                  <ol className="space-y-3 border-l border-border-strong pl-4">
                    {history.map((h, i) => (
                      <li key={`${h.at}-${i}`} className="relative text-sm">
                        <span aria-hidden className={cn('absolute -left-[1.35rem] top-1.5 size-2 rounded-full', i === 0 ? 'bg-accent' : 'bg-border-strong')} />
                        <p className="font-medium">{CASE_STATE_LABELS[h.state]}</p>
                        <p className="font-mono text-2xs text-fg-muted">
                          {ictText(h.at)} · {h.by}
                        </p>
                      </li>
                    ))}
                  </ol>
                </section>

                <section aria-labelledby="sheet-notes" className="space-y-2">
                  <h3 id="sheet-notes" className="text-sm font-semibold">
                    Ghi chú nội bộ ({card.record.notes.length})
                  </h3>
                  {card.record.notes.length === 0 ? <p className="text-sm text-fg-muted">Chưa có ghi chú.</p> : null}
                  <ul className="space-y-2">
                    {card.record.notes.map((n) => (
                      <li key={n.id} className="flex items-start gap-2 rounded-input border border-border-subtle bg-surface p-2.5 text-sm">
                        <div className="min-w-0 flex-1">
                          <p className="whitespace-pre-line break-words">{n.text}</p>
                          <p className="mt-1 font-mono text-2xs text-fg-muted">
                            {n.by} · {ictText(n.at)}
                          </p>
                        </div>
                        <WhyDisabled reason={manageReason}>
                          <Button variant="ghost" size="icon-sm" aria-label="Xoá ghi chú" disabled={!manage} onClick={() => setNoteToDelete(n)}>
                            <Trash2 aria-hidden />
                          </Button>
                        </WhyDisabled>
                      </li>
                    ))}
                  </ul>
                  <div className="space-y-2">
                    <Label htmlFor="note-text" className="sr-only">
                      Nội dung ghi chú
                    </Label>
                    <Textarea id="note-text" value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="Thêm ghi chú cho hồ sơ này" className="min-h-20" disabled={!manage} maxLength={500} />
                    <WhyDisabled reason={manageReason}>
                      <Button size="sm" variant="outline" disabled={!manage || noteText.trim().length === 0} onClick={addNote}>
                        Thêm ghi chú
                      </Button>
                    </WhyDisabled>
                  </div>
                </section>

                {card.isIntake ? (
                  <section className="border-t border-border-subtle pt-4">
                    <WhyDisabled reason={manageReason}>
                      <Button variant="danger" size="sm" disabled={!manage} onClick={() => setConfirmDelete(true)}>
                        <Trash2 aria-hidden /> Xoá hồ sơ nhập tay
                      </Button>
                    </WhyDisabled>
                  </section>
                ) : null}
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Xoá hồ sơ nhập tay?"
        description={card ? `Hồ sơ ${card.token} (${card.caseId}) sẽ bị xoá khỏi danh sách theo dõi. Thao tác này được ghi vào nhật ký.` : undefined}
        confirmLabel="Xoá hồ sơ"
        destructive
        onConfirm={deleteCase}
      />
      <ConfirmDialog
        open={noteToDelete !== null}
        onOpenChange={(o) => !o && setNoteToDelete(null)}
        title="Xoá ghi chú này?"
        description="Ghi chú sẽ bị xoá khỏi hồ sơ."
        confirmLabel="Xoá ghi chú"
        destructive
        onConfirm={removeNote}
      />
    </>
  )
}
