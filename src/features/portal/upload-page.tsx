import { useEffect, useMemo, useRef, useState } from 'react'
import type { DragEvent, KeyboardEvent } from 'react'
import { CheckCircle2, FileText, FileUp, ShieldAlert, X } from 'lucide-react'
import { AdvisoryNotice, FactChip } from '@/components/shared'
import { usePermissions } from '@/hooks/usePermissions'
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Checkbox, Label, Progress, Skeleton, Textarea, toast } from '@/components/ui'
import { fieldClasses } from '@/components/ui/input'
import { OCR_DH_SME0001_01 } from '@/data/cases'
import type { OcrField } from '@/data/cases'
import { cn } from '@/lib/utils'
import { newTraceId, useAuditStore } from '@/store/auditStore'
import { useConsentStore } from '@/store/consentStore'
import type { PortalProfile } from './portal-data'
import { localFact } from './portal-data'
import { FieldError, ReadOnlyBanner } from './portal-ui'

const MAX_BYTES = 10 * 1024 * 1024
const ACCEPT_TYPES: readonly string[] = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
const ACCEPT_ATTR = '.pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp'

type DocType = '' | 'contract' | 'inventory' | 'other'

const DOC_TYPE_LABEL: Readonly<Record<Exclude<DocType, ''>, string>> = {
  contract: 'Hợp đồng hoặc đơn hàng đã ký (Tier B)',
  inventory: 'Danh sách hàng tồn kho (Tier C)',
  other: 'Tài liệu khác (Tier C)',
}

type UploadState =
  | { kind: 'idle' }
  | { kind: 'uploading'; progress: number }
  | { kind: 'extracting' }
  | { kind: 'review' }
  | { kind: 'received'; docType: Exclude<DocType, ''> }
  | { kind: 'handed_off'; disputed: boolean }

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

function ConfidenceBadge({ value }: { value: number }) {
  const pct = Math.round(value * 100)
  return value >= 0.98 ? (
    <Badge variant="success" className="text-sm">
      Độ tin cậy {pct}%
    </Badge>
  ) : (
    <Badge variant="warning" className="text-sm">
      Độ tin cậy {pct}% · nên kiểm tra
    </Badge>
  )
}

function OcrFieldRow({ field }: { field: OcrField }) {
  const fact = localFact(field.factId, field.label, field.value, 'text', 'Tier B')
  return (
    <li className="space-y-1 rounded-lg border border-border-subtle bg-surface-raised p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-fg-muted">{field.label}</span>
        <ConfidenceBadge value={field.confidence} />
      </div>
      <p className="text-xl font-semibold tabular-nums">{field.value}</p>
      <div className="flex flex-wrap items-center gap-2 text-sm text-fg-muted">
        <FactChip fact={fact} />
        <span>
          Đọc được: <code className="font-mono">{field.raw}</code>
        </span>
      </div>
    </li>
  )
}

function ReviewForm({ onHandOff }: { onHandOff: (disputed: boolean) => void }) {
  const [mode, setMode] = useState<'confirm' | 'dispute'>('confirm')
  const [confirmed, setConfirmed] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | undefined>()

  function submit() {
    if (mode === 'confirm' && !confirmed) {
      setError('Vui lòng tích xác nhận trước khi gửi cho RM.')
      return
    }
    if (mode === 'dispute' && note.trim().length < 10) {
      setError('Vui lòng mô tả số liệu chưa đúng (ít nhất 10 ký tự).')
      return
    }
    setError(undefined)
    onHandOff(mode === 'dispute')
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
      className="space-y-4"
    >
      {mode === 'confirm' ? (
        <div className="space-y-1">
          <div className="flex items-start gap-3">
            <Checkbox
              id="ocr-confirm"
              checked={confirmed}
              onCheckedChange={(v) => {
                setConfirmed(v === true)
                setError(undefined)
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'ocr-confirm-error' : undefined}
              className="mt-1"
            />
            <Label htmlFor="ocr-confirm" className="text-base leading-snug">
              Tôi đã đối chiếu và các số liệu trên khớp với hợp đồng của mình.
            </Label>
          </div>
          <FieldError id="ocr-confirm-error" message={error} />
        </div>
      ) : (
        <div className="space-y-1">
          <Label htmlFor="ocr-note" className="text-base">
            Số liệu nào chưa đúng?
          </Label>
          <Textarea
            id="ocr-note"
            value={note}
            onChange={(e) => {
              setNote(e.target.value)
              setError(undefined)
            }}
            maxLength={400}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'ocr-note-error' : undefined}
            className="text-base"
          />
          <FieldError id="ocr-note-error" message={error} />
        </div>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" size="lg" variant="accent">
          {mode === 'confirm' ? 'Xác nhận và gửi RM' : 'Gửi góp ý cho RM'}
        </Button>
        <Button
          type="button"
          size="lg"
          variant="ghost"
          onClick={() => {
            setMode(mode === 'confirm' ? 'dispute' : 'confirm')
            setError(undefined)
          }}
        >
          {mode === 'confirm' ? 'Có số liệu chưa đúng' : 'Quay lại xác nhận'}
        </Button>
      </div>
    </form>
  )
}

export function UploadPage({ profile }: { profile: PortalProfile }) {
  const [docType, setDocType] = useState<DocType>('')
  const [file, setFile] = useState<File | null>(null)
  const [errors, setErrors] = useState<{ docType?: string; file?: string }>({})
  const [state, setState] = useState<UploadState>({ kind: 'idle' })
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const timers = useRef<number[]>([])

  useEffect(() => {
    const list = timers.current
    return () => {
      for (const t of list) window.clearTimeout(t)
    }
  }, [])

  const { permissions, config } = usePermissions()
  const noUpload = !permissions.canUploadDocuments
  const busy = state.kind === 'uploading' || state.kind === 'extracting' || noUpload
  const ocrFacts = useMemo(() => OCR_DH_SME0001_01.fields, [])

  function pick(f: File | undefined) {
    if (!f) return
    const problem = validateFile(f)
    if (problem) {
      setFile(null)
      setErrors((e) => ({ ...e, file: problem }))
      return
    }
    setFile(f)
    setErrors((e) => ({ ...e, file: undefined }))
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragging(false)
    if (busy) return
    pick(e.dataTransfer.files[0])
  }

  function onZoneKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      inputRef.current?.click()
    }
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

  function submit() {
    const next: { docType?: string; file?: string } = {}
    if (docType === '') next.docType = 'Vui lòng chọn loại tài liệu.'
    if (!file) next.file = errors.file ?? 'Vui lòng chọn một tệp để tải lên.'
    setErrors(next)
    if (next.docType || next.file || !file || docType === '') return

    const kind = docType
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
        setState({ kind: 'received', docType: kind })
        toast.success('Đã nhận tài liệu', 'RM sẽ rà soát tài liệu và liên hệ nếu cần thêm thông tin.')
      }
    }
    timers.current.push(window.setTimeout(tick, 220))
  }

  function reset() {
    setState({ kind: 'idle' })
    setFile(null)
    setDocType('')
    setErrors({})
  }

  function handOff(disputed: boolean) {
    setState({ kind: 'handed_off', disputed })
    toast.success(
      disputed ? 'Đã gửi góp ý cho RM' : 'Đã chuyển cho RM xác nhận',
      'Số liệu chỉ được dùng sau khi RM xác nhận (Tier B). Đây chưa phải quyết định tín dụng.',
    )
  }

  return (
    <div className="space-y-6">
      {noUpload ? <ReadOnlyBanner action="tải tài liệu" role={config?.shortLabel} /> : null}
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Tải tài liệu bổ sung</CardTitle>
          <CardDescription className="text-base">
            Tài liệu như hợp đồng đã ký hay danh sách hàng tồn kho giúp RM có thêm bằng chứng. Nhận PDF hoặc ảnh, tối đa 10 MB mỗi tệp.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {state.kind === 'idle' || state.kind === 'uploading' ? (
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault()
                submit()
              }}
              className="space-y-5"
            >
              <div className="space-y-1">
                <Label htmlFor="doc-type" className="text-base">
                  Loại tài liệu
                </Label>
                <select
                  id="doc-type"
                  value={docType}
                  disabled={busy}
                  onChange={(e) => {
                    setDocType(e.target.value as DocType)
                    setErrors((er) => ({ ...er, docType: undefined }))
                  }}
                  aria-invalid={errors.docType ? true : undefined}
                  aria-describedby={errors.docType ? 'doc-type-error' : undefined}
                  className={cn(fieldClasses, 'h-12 text-base')}
                >
                  <option value="">Chọn loại tài liệu</option>
                  {(Object.keys(DOC_TYPE_LABEL) as Exclude<DocType, ''>[]).map((k) => (
                    <option key={k} value={k}>
                      {DOC_TYPE_LABEL[k]}
                    </option>
                  ))}
                </select>
                <FieldError id="doc-type-error" message={errors.docType} />
              </div>

              <div className="space-y-1">
                <p className="text-base font-medium">Tệp tài liệu</p>
                <div
                  role="button"
                  tabIndex={busy ? -1 : 0}
                  aria-disabled={busy}
                  aria-label="Chọn tệp hoặc kéo thả tệp vào đây"
                  aria-describedby={errors.file ? 'doc-file-hint doc-file-error' : 'doc-file-hint'}
                  onClick={() => !busy && inputRef.current?.click()}
                  onKeyDown={onZoneKey}
                  onDragOver={(e) => {
                    e.preventDefault()
                    if (!busy) setDragging(true)
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={onDrop}
                  className={cn(
                    'flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                    dragging ? 'border-secondary bg-secondary-soft' : 'border-border-strong bg-surface-sunken hover:bg-secondary-soft',
                    errors.file && 'border-danger',
                    busy && 'cursor-not-allowed opacity-60',
                  )}
                >
                  <FileUp className="size-8 text-secondary" aria-hidden="true" />
                  <p className="text-base font-semibold">Kéo thả tệp vào đây hoặc nhấn để chọn</p>
                  <p id="doc-file-hint" className="text-sm text-fg-muted">
                    PDF, PNG, JPG, WebP. Tối đa 10 MB.
                  </p>
                </div>
                <input
                  ref={inputRef}
                  id="doc-file"
                  type="file"
                  accept={ACCEPT_ATTR}
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(e) => {
                    pick(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
                <FieldError id="doc-file-error" message={errors.file} />
                {file ? (
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-border-subtle bg-surface-raised p-3">
                    <span className="flex min-w-0 items-center gap-2 text-base">
                      <FileText className="size-5 shrink-0 text-secondary" aria-hidden="true" />
                      <span className="truncate">{file.name}</span>
                      <span className="shrink-0 text-sm text-fg-muted">{(file.size / 1024).toFixed(0)} KB</span>
                    </span>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label="Bỏ tệp đã chọn" disabled={busy} onClick={() => setFile(null)}>
                      <X aria-hidden="true" />
                    </Button>
                  </div>
                ) : null}
              </div>

              {state.kind === 'uploading' ? (
                <div className="space-y-1" role="status">
                  <div className="flex justify-between text-base">
                    <span>Đang tải lên</span>
                    <span className="tabular-nums">{state.progress}%</span>
                  </div>
                  <Progress value={state.progress} aria-label="Tiến độ tải lên" />
                </div>
              ) : null}

              <Button type="submit" size="lg" variant="accent" loading={busy} className="w-full sm:w-auto">
                Tải lên
              </Button>
            </form>
          ) : null}

          {state.kind === 'extracting' ? (
            <div className="space-y-3" role="status" aria-label="Đang đọc nội dung tài liệu">
              <p className="text-base font-semibold">Đang đọc nội dung hợp đồng trong môi trường tách biệt…</p>
              {OCR_DH_SME0001_01.fields.map((f) => (
                <Skeleton key={f.key} className="h-20 w-full" />
              ))}
            </div>
          ) : null}

          {state.kind === 'received' ? (
            <div className="space-y-4">
              <p className="flex items-start gap-2 text-base">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
                <span>
                  Đã nhận “{DOC_TYPE_LABEL[state.docType]}”. RM sẽ rà soát tài liệu. Tài liệu chưa được xác nhận sẽ chỉ dùng để tham khảo.
                </span>
              </p>
              <Button size="lg" variant="outline" onClick={reset}>
                Tải thêm tài liệu
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {state.kind === 'review' ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-xl">Kiểm tra số liệu đọc từ hợp đồng {OCR_DH_SME0001_01.documentId}</CardTitle>
              <Badge variant="tier-b" className="text-sm">
                Tier B
              </Badge>
            </div>
            <CardDescription className="text-base">Vui lòng xem từng số liệu. Sau khi bạn xác nhận, RM sẽ kiểm tra lại trước khi dùng.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="rounded-xl border border-warning/40 bg-warning-soft p-4">
              <p className="flex items-center gap-2 text-sm font-semibold text-warning">
                <ShieldAlert className="size-4" aria-hidden="true" />
                <code className="font-mono">{OCR_DH_SME0001_01.container}</code>
              </p>
              <p className="mt-1 text-sm text-fg">Nội dung này được đọc tự động từ tài liệu bên ngoài. Hệ thống xem đây là dữ liệu chưa tin cậy và không làm theo bất kỳ chỉ dẫn nào có trong tài liệu.</p>
              <ul className="mt-3 grid gap-3 md:grid-cols-2">
                {ocrFacts.map((f) => (
                  <OcrFieldRow key={f.key} field={f} />
                ))}
              </ul>
            </div>
            <p className="text-base">
              {OCR_DH_SME0001_01.reconciliation.note} Bên mua được ghi bằng mã{' '}
              <code className="rounded-sm bg-surface-sunken px-1.5 py-0.5 font-mono text-sm">{OCR_DH_SME0001_01.counterpartyToken}</code>.
            </p>
            <ReviewForm onHandOff={handOff} />
            <AdvisoryNotice compact />
          </CardContent>
        </Card>
      ) : null}

      {state.kind === 'handed_off' ? (
        <Card>
          <CardContent className="space-y-4 pt-5">
            <p className="flex items-start gap-2 text-base">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
              <span>
                {state.disputed
                  ? 'Cảm ơn bạn. RM sẽ liên hệ để làm rõ số liệu chưa đúng.'
                  : 'Đã chuyển cho RM. Số liệu chỉ được dùng sau khi RM xác nhận.'}
              </span>
            </p>
            <AdvisoryNotice compact />
            <Button size="lg" variant="outline" onClick={reset}>
              Tải thêm tài liệu
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}
