import { useEffect, useMemo, useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { CheckCircle2, FileText, FileUp, ShieldCheck, X } from 'lucide-react'
import { Link } from 'react-router'
import { usePermissions } from '@/hooks/usePermissions'
import { Badge, Button, Card, Label, Progress, Skeleton, Textarea, toast } from '@/components/ui'
import { OCR_DH_SME0001_01 } from '@/data/cases'
import type { OcrField } from '@/data/cases'
import { DOC_CIC_AUTH, DOC_STATEMENT, DOC_TAX } from '@/engine/view'
import { cn } from '@/lib/utils'
import { newTraceId, useAuditStore } from '@/store/auditStore'
import { CONSENT_SCOPES, emptyConsent, isConsentActive, useConsentStore } from '@/store/consentStore'
import { useNotificationStore } from '@/store/notificationStore'
import { buildDocMap, type DocItem } from '@/features/docs/doc-map'
import { DocMapCard } from '@/features/docs/doc-map-card'
import type { PortalProfile } from './portal-data'
import { PLAIN_SCOPE, localFact } from './portal-data'
import { FieldError, Helper, QuietAdvisory, ReadOnlyBanner, ScopeStatusBadge, SourceInfo, usePortalTo } from './portal-ui'

const MAX_BYTES = 10 * 1024 * 1024
const ACCEPT_TYPES: readonly string[] = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
const ACCEPT_ATTR = '.pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp'

type DocKind = 'contract' | 'inventory' | 'other'

interface DocRow {
  key: string
  name: string
  why: string
  kind: DocKind
  required: boolean
}

type UploadState =
  | { kind: 'idle' }
  | { kind: 'uploading'; progress: number }
  | { kind: 'extracting' }
  | { kind: 'review' }

type RowStatus = 'todo' | 'uploading' | 'reading' | 'review' | 'sent'

const STATUS_VIEW: Readonly<Record<RowStatus, { label: string; variant: 'neutral' | 'info' | 'warning' | 'success' }>> = {
  todo: { label: 'Chưa gửi', variant: 'neutral' },
  uploading: { label: 'Đang tải', variant: 'info' },
  reading: { label: 'Đang đọc', variant: 'info' },
  review: { label: 'Chờ bạn xác nhận', variant: 'warning' },
  sent: { label: 'Đã gửi cho chuyên viên', variant: 'success' },
}

const WHY: Readonly<Record<string, string>> = {
  [DOC_TAX]: 'Cho thấy doanh thu thật của bạn.',
  [DOC_STATEMENT]: 'Cho thấy tiền vào, tiền ra trong 12 tháng.',
  [DOC_CIC_AUTH]: 'Để ngân hàng xem thông tin tín dụng khi bạn đồng ý.',
}

function whyFor(label: string): string {
  if (WHY[label]) return WHY[label]
  if (label.startsWith('Giấy chứng nhận đăng ký')) return 'Xác nhận việc kinh doanh của bạn là hợp pháp.'
  if (label.startsWith('Báo cáo tài chính')) return 'Cho thấy tình hình kinh doanh gần đây.'
  return 'Chuyên viên cần giấy tờ này để hoàn thiện hồ sơ.'
}

/**
 * Rows come from the document map, so "Bạn cần gửi" lists exactly what the map says the
 * customer must do; everything the bank already has or fetches is never asked for.
 */
function buildRows(todo: readonly DocItem[]): DocRow[] {
  const rows: DocRow[] = todo.map((i) => ({
    key: i.key === 'po' ? 'contract' : i.key === 'stock' ? 'inventory' : `doc-${i.key}`,
    name: i.label,
    why: i.key === 'kyc' ? 'Để ngân hàng biết đúng người đại diện. Chụp hai mặt căn cước là được.' : i.key === 'po' ? 'Để tính đúng số tiền khách sắp trả cho bạn.' : i.key === 'tax' || i.key === 'fin' ? whyFor(i.key === 'tax' ? DOC_TAX : 'Báo cáo tài chính') : i.hint,
    kind: i.key === 'po' ? 'contract' : i.key === 'stock' ? 'inventory' : 'other',
    required: true,
  }))
  if (!rows.some((r) => r.key === 'inventory'))
    rows.push({ key: 'inventory', name: 'Danh sách hàng tồn kho', why: 'Để chuyên viên biết bạn còn bao nhiêu hàng.', kind: 'inventory', required: false })
  rows.push({ key: 'other', name: 'Giấy tờ khác', why: 'Giấy tờ khác mà bạn muốn chuyên viên xem.', kind: 'other', required: false })
  return rows
}

function validateFile(file: File): string | undefined {
  if (!ACCEPT_TYPES.includes(file.type)) return 'Chỉ nhận tệp PDF, PNG, JPG hoặc WebP.'
  if (file.size > MAX_BYTES) return `Tệp lớn hơn 10 MB (${(file.size / 1024 / 1024).toFixed(1)} MB). Vui lòng chọn tệp nhỏ hơn.`
  if (file.size === 0) return 'Tệp rỗng. Vui lòng chọn tệp khác.'
  return undefined
}

function extensionOf(file: File): string {
  const dot = file.name.lastIndexOf('.')
  return dot >= 0 ? file.name.slice(dot + 1).toLowerCase() : 'unknown'
}

function OcrFieldRow({ field }: { field: OcrField }) {
  const fact = localFact(field.factId, field.label, field.value, 'text', 'Tier B')
  const clear = field.confidence >= 0.98
  return (
    <li className="flex items-start justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="text-sm text-fg-muted">{field.label}</p>
        <p className="mt-0.5 break-words text-lg font-semibold tabular-nums">{field.value}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Badge variant={clear ? 'success' : 'warning'} className="text-sm">
          {clear ? 'Đọc rõ' : 'Xem kỹ giúp'}
        </Badge>
        <SourceInfo fact={fact} label="Xem nguồn số liệu" />
      </div>
    </li>
  )
}

function ReviewPanel({ onHandOff }: { onHandOff: (disputed: boolean) => void }) {
  const [dispute, setDispute] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | undefined>()

  function sendNote() {
    if (note.trim().length < 10) {
      setError('Vui lòng mô tả chỗ chưa đúng (ít nhất 10 ký tự).')
      return
    }
    setError(undefined)
    onHandOff(true)
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h3 className="text-lg font-semibold tracking-tight">Bạn xem lại giúp các con số này</h3>
        <p className="text-[15px] leading-relaxed text-fg-muted">CapMate đọc từ ảnh bạn gửi. Khớp với hợp đồng thì bấm “Đúng, gửi cho chuyên viên”.</p>
      </div>
      <ul className="divide-y divide-border-subtle rounded-card border border-border-subtle bg-surface-raised px-4">
        {OCR_DH_SME0001_01.fields.map((f) => (
          <OcrFieldRow key={f.key} field={f} />
        ))}
      </ul>
      {OCR_DH_SME0001_01.reconciliation.matches ? (
        <p className="flex items-start gap-2 text-[15px] leading-relaxed">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
          Chi phí trong hợp đồng khớp với một khoản phải trả đã có trong hồ sơ của bạn.
        </p>
      ) : null}

      {dispute ? (
        <form
          noValidate
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            sendNote()
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="ocr-note" className="text-base">
              Chỗ nào chưa đúng?
            </Label>
            <Textarea
              id="ocr-note"
              value={note}
              onChange={(e) => {
                setNote(e.target.value)
                setError(undefined)
              }}
              maxLength={400}
              rows={4}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'ocr-note-error' : undefined}
              className="text-base"
            />
            <FieldError id="ocr-note-error" message={error} />
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button type="submit" size="lg" className="w-full sm:w-auto">
              Gửi góp ý cho chuyên viên
            </Button>
            <Button
              type="button"
              size="lg"
              variant="ghost"
              className="w-full sm:w-auto"
              onClick={() => {
                setDispute(false)
                setError(undefined)
              }}
            >
              Quay lại
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button size="lg" className="w-full sm:w-auto" onClick={() => onHandOff(false)}>
              Đúng, gửi cho chuyên viên
            </Button>
            <Button size="lg" variant="outline" className="w-full sm:w-auto" onClick={() => setDispute(true)}>
              Có chỗ sai
            </Button>
          </div>
          <Helper>Chuyên viên sẽ kiểm tra lại rồi mới dùng. Đây chưa phải cam kết cho vay.</Helper>
        </div>
      )}
    </div>
  )
}

interface PickerProps {
  row: DocRow
  file: File | null
  error: string | undefined
  busy: boolean
  progress: number | null
  onPick: (f: File | undefined) => void
  onClear: () => void
  onSubmit: () => void
  onClose: () => void
}

function Picker({ row, file, error, busy, progress, onPick, onClear, onSubmit, onClose }: PickerProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragging(false)
    if (!busy) onPick(e.dataTransfer.files[0])
  }

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      <div
        onDragOver={(e) => {
          e.preventDefault()
          if (!busy) setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'flex flex-col items-center gap-3 rounded-card border-2 border-dashed px-4 py-8 text-center transition-colors duration-150',
          dragging ? 'border-accent bg-accent-soft' : 'border-border-strong bg-surface-sunken',
          error && 'border-danger',
        )}
      >
        <FileUp className="size-8 text-accent" aria-hidden="true" />
        <p className="text-base font-semibold">Kéo tệp vào đây, hoặc bấm nút bên dưới</p>
        <Button type="button" size="lg" variant="outline" disabled={busy} onClick={() => inputRef.current?.click()}>
          Chọn tệp
        </Button>
        <p id="doc-file-hint" className="text-sm text-fg-muted">
          Nhận PDF hoặc ảnh (PNG, JPG, WebP). Tối đa 10 MB.
        </p>
        <input
          ref={inputRef}
          id="doc-file"
          type="file"
          accept={ACCEPT_ATTR}
          className="sr-only"
          tabIndex={-1}
          aria-label={`Chọn tệp cho ${row.name}`}
          aria-describedby="doc-file-hint"
          onChange={(e) => {
            onPick(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </div>
      <FieldError id="doc-file-error" message={error} />

      {file ? (
        <div className="flex items-center justify-between gap-2 rounded-card border border-border-subtle bg-surface-raised p-3">
          <span className="flex min-w-0 items-center gap-2 text-base">
            <FileText className="size-5 shrink-0 text-accent" aria-hidden="true" />
            <span className="truncate">{file.name}</span>
            <span className="shrink-0 text-sm text-fg-muted">{(file.size / 1024).toFixed(0)} KB</span>
          </span>
          <Button type="button" variant="ghost" size="icon" className="size-11" aria-label="Bỏ tệp đã chọn" disabled={busy} onClick={onClear}>
            <X aria-hidden="true" />
          </Button>
        </div>
      ) : null}

      {progress !== null ? (
        <div className="space-y-1" role="status">
          <div className="flex justify-between text-base">
            <span>Đang tải lên</span>
            <span className="tabular-nums">{progress}%</span>
          </div>
          <Progress value={progress} aria-label="Tiến độ tải lên" />
        </div>
      ) : null}

      <div className="space-y-2">
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button type="submit" size="lg" loading={busy} className="w-full sm:w-auto">
            Gửi cho chuyên viên
          </Button>
          <Button type="button" size="lg" variant="ghost" disabled={busy} onClick={onClose} className="w-full sm:w-auto">
            Để sau
          </Button>
        </div>
        <Helper>Chỉ chuyên viên của bạn xem được. Chưa phải cam kết vay.</Helper>
      </div>
    </form>
  )
}

export function UploadPage({ profile }: { profile: PortalProfile }) {
  const to = usePortalTo()
  const consent = useConsentStore((s) => s.byCase[profile.id]) ?? emptyConsent(profile.id)
  const consentOk = isConsentActive(consent)
  const docMap = useMemo(() => buildDocMap(profile.sme, consentOk), [profile.sme, consentOk])
  const rows = useMemo(() => buildRows(docMap.clientTodo), [docMap])
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const [sent, setSent] = useState<Readonly<Record<string, boolean>>>({})
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | undefined>()
  const [state, setState] = useState<UploadState>({ kind: 'idle' })
  const [notice, setNotice] = useState<string | null>(null)
  const timers = useRef<number[]>([])

  useEffect(() => {
    const list = timers.current
    return () => {
      for (const t of list) window.clearTimeout(t)
    }
  }, [])

  const { permissions, config } = usePermissions()
  const noUpload = !permissions.canUploadDocuments
  const working = state.kind === 'uploading' || state.kind === 'extracting'
  const busy = working || noUpload

  const required = rows.filter((r) => r.required)
  const sentRequired = required.filter((r) => sent[r.key]).length
  const optional = rows.filter((r) => !r.required)
  const activeRow = rows.find((r) => r.key === activeKey) ?? null

  function statusOf(row: DocRow): RowStatus {
    if (sent[row.key]) return 'sent'
    if (row.key !== activeKey) return 'todo'
    if (state.kind === 'uploading') return 'uploading'
    if (state.kind === 'extracting') return 'reading'
    if (state.kind === 'review') return 'review'
    return 'todo'
  }

  function open(row: DocRow) {
    if (working || state.kind === 'review') return
    setActiveKey(row.key)
    setFile(null)
    setFileError(undefined)
    setNotice(null)
  }

  function close() {
    setActiveKey(null)
    setFile(null)
    setFileError(undefined)
    setState({ kind: 'idle' })
  }

  function pick(f: File | undefined) {
    if (!f) return
    const problem = validateFile(f)
    if (problem) {
      setFile(null)
      setFileError(problem)
      return
    }
    setFile(f)
    setFileError(undefined)
  }

  function audit(action: 'DOC_UPLOADED' | 'OCR_EXTRACTED', detail: string, agent: boolean) {
    useAuditStore.getState().append({
      actor: agent ? 'agent:ocr-sandbox' : `customer:${profile.token}`,
      actorKind: agent ? 'agent' : 'customer',
      action,
      caseId: profile.id,
      businessToken: profile.token,
      detail,
      traceId: newTraceId(),
      consentVersion: `consent-v${useConsentStore.getState().get(profile.id).version}`,
    })
  }

  function notifyRm(title: string, body: string) {
    useNotificationStore.getState().push({ kind: 'document_uploaded', caseId: profile.id, title: `${profile.token}: ${title}`, body })
  }

  function markSent(key: string, message: string) {
    setSent((s) => ({ ...s, [key]: true }))
    setNotice(message)
    setActiveKey(null)
    setFile(null)
    setState({ kind: 'idle' })
  }

  function submit() {
    if (!activeRow) return
    if (!file) {
      setFileError(fileError ?? 'Vui lòng chọn một tệp để gửi.')
      return
    }
    const kind = activeRow.kind
    const key = activeRow.key
    const name = activeRow.name
    const size = Math.round(file.size / 1024)
    const ext = extensionOf(file)
    setState({ kind: 'uploading', progress: 0 })
    let progress = 0
    const tick = () => {
      progress = Math.min(100, progress + 20)
      setState({ kind: 'uploading', progress })
      if (progress < 100) {
        timers.current.push(window.setTimeout(tick, 220))
        return
      }
      audit('DOC_UPLOADED', `Tải lên tài liệu loại ${kind} (${size} KB, .${ext}); đưa vào sandbox untrusted_document_content`, false)
      if (kind === 'contract' && profile.id === 'SME0001') {
        setState({ kind: 'extracting' })
        timers.current.push(
          window.setTimeout(() => {
            audit('OCR_EXTRACTED', `OCR ${OCR_DH_SME0001_01.documentId} (${OCR_DH_SME0001_01.sourceId}): ${OCR_DH_SME0001_01.fields.length} trường, chờ khách và RM xác nhận`, true)
            setState({ kind: 'review' })
          }, 1500),
        )
      } else {
        notifyRm(`khách vừa gửi “${name}”`, 'Giấy tờ đã vào hồ sơ, chờ bạn xem.')
        markSent(key, `Đã gửi “${name}” cho chuyên viên. Chuyên viên sẽ xem và liên hệ nếu cần thêm thông tin.`)
        toast.success('Đã gửi cho chuyên viên', 'Chuyên viên sẽ xem giấy tờ và liên hệ nếu cần thêm thông tin.')
      }
    }
    timers.current.push(window.setTimeout(tick, 220))
  }

  function handOff(disputed: boolean) {
    if (!activeRow) return
    notifyRm(
      disputed ? 'khách báo số liệu hợp đồng chưa đúng' : 'khách vừa gửi hợp đồng đã ký',
      disputed ? 'Bạn gọi khách hỏi lại trước khi dùng số liệu này.' : 'Khách đã xem và xác nhận các con số. Còn chờ bạn kiểm tra lại.',
    )
    markSent(
      activeRow.key,
      disputed ? 'Cảm ơn bạn. Chuyên viên sẽ liên hệ để làm rõ chỗ chưa đúng.' : 'Đã gửi cho chuyên viên. Chuyên viên sẽ kiểm tra lại số liệu trước khi dùng.',
    )
    toast.success(disputed ? 'Đã gửi góp ý cho chuyên viên' : 'Đã gửi cho chuyên viên', 'Chuyên viên sẽ kiểm tra lại số liệu trước khi dùng.')
  }

  function renderRow(row: DocRow) {
    const status = statusOf(row)
    const view = STATUS_VIEW[status]
    const isActive = row.key === activeKey
    return (
      <li key={row.key}>
        <Card className={cn('p-5', isActive && 'border-accent-line')}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <h3 className="text-base font-semibold leading-snug">{row.name}</h3>
              <p className="text-[15px] leading-relaxed text-fg-muted">
                <span className="font-medium text-fg">Vì sao cần: </span>
                {row.why}
              </p>
            </div>
            <Badge variant={view.variant} className="shrink-0 text-sm">
              {view.label}
            </Badge>
          </div>

          {!isActive && status !== 'sent' ? (
            <Button variant="outline" size="lg" className="mt-4 w-full sm:w-auto" disabled={busy || state.kind === 'review'} onClick={() => open(row)}>
              <FileUp aria-hidden="true" />
              Gửi giấy tờ này
            </Button>
          ) : null}

          {isActive ? (
            <div className="mt-5 border-t border-border-subtle pt-5">
              {state.kind === 'extracting' ? (
                <div className="space-y-3" role="status" aria-label="Đang đọc nội dung giấy tờ">
                  <p className="text-base font-semibold">Đang đọc hợp đồng của bạn. Vui lòng đợi vài giây…</p>
                  {OCR_DH_SME0001_01.fields.map((f) => (
                    <Skeleton key={f.key} className="h-12 w-full" />
                  ))}
                </div>
              ) : state.kind === 'review' ? (
                <ReviewPanel onHandOff={handOff} />
              ) : (
                <Picker
                  row={row}
                  file={file}
                  error={fileError}
                  busy={busy}
                  progress={state.kind === 'uploading' ? state.progress : null}
                  onPick={pick}
                  onClear={() => setFile(null)}
                  onSubmit={submit}
                  onClose={close}
                />
              )}
            </div>
          ) : null}
        </Card>
      </li>
    )
  }

  const allSent = required.length > 0 && sentRequired === required.length
  const pct = required.length === 0 ? 100 : Math.round((sentRequired / required.length) * 100)

  return (
    <div className="space-y-6">
      {noUpload ? <ReadOnlyBanner action="gửi giấy tờ" role={config?.shortLabel} /> : null}

      <div className="space-y-3">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold leading-snug tracking-tight sm:text-2xl">
            {required.length === 0 ? 'Bạn đã gửi đủ giấy tờ cần thiết.' : allSent ? 'Bạn đã gửi đủ giấy tờ. Cảm ơn bạn!' : 'Gửi thêm giấy tờ để được tư vấn nhanh hơn'}
          </h2>
          <p className="text-base leading-relaxed text-fg-muted">Chụp bằng điện thoại rồi gửi là được.</p>
        </div>
        {required.length > 0 ? (
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-base font-semibold tabular-nums">
                Đã gửi {sentRequired}/{required.length} giấy tờ
              </p>
              <p className="text-sm tabular-nums text-fg-muted">{pct}%</p>
            </div>
            <Progress value={pct} aria-label={`Đã gửi ${sentRequired} trên ${required.length} giấy tờ`} />
          </div>
        ) : null}
      </div>

      {notice ? (
        <p role="status" className="flex items-start gap-2 rounded-card border border-success-line bg-success-soft p-4 text-[15px] leading-relaxed text-fg">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
          {notice}
        </p>
      ) : null}

      <DocMapCard map={docMap} audience="sme" />

      {required.length > 0 ? (
        <section className="space-y-3" aria-labelledby="docs-required">
          <h2 id="docs-required" className="text-lg font-semibold tracking-tight">
            Bạn cần gửi
          </h2>
          <ul className="space-y-3">{required.map(renderRow)}</ul>
        </section>
      ) : null}

      <section className="space-y-3" aria-labelledby="docs-optional">
        <h2 id="docs-optional" className="text-lg font-semibold tracking-tight">
          Gửi thêm nếu bạn muốn
        </h2>
        <ul className="space-y-3">{optional.map(renderRow)}</ul>
      </section>

      <Card variant="sunken" className="space-y-3 p-5">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <ShieldCheck className="size-5 text-accent" aria-hidden="true" />
          Ngân hàng tự lấy được
        </h2>
        <p className="text-[15px] leading-relaxed text-fg-muted">Những thông tin này bạn không cần gửi, nếu bạn bật quyền chia sẻ.</p>
        <ul className="space-y-1">
          {CONSENT_SCOPES.map((scope) => (
            <li key={scope} className="flex flex-wrap items-center justify-between gap-2 py-1 text-[15px]">
              <span>{PLAIN_SCOPE[scope]}</span>
              <ScopeStatusBadge status={consent.scopes[scope]} />
            </li>
          ))}
        </ul>
        <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
          <Link to={to('/consent')}>Xem quyền chia sẻ</Link>
        </Button>
      </Card>

      <QuietAdvisory />
    </div>
  )
}
