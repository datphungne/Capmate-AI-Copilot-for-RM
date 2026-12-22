import { useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { AdvisoryNotice } from '@/components/shared'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  toast,
} from '@/components/ui'
import type { ScopeCode } from '@/data/types'
import { formatDate, formatVnd } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useCaseStore, type IntakeSegment } from '@/store/caseStore'
import { SNAPSHOT_DATE, addDaysIso } from './pipeline-model'

export const INDUSTRIES: readonly string[] = [
  'Bao bì và nhựa',
  'Bán lẻ trên sàn thương mại điện tử',
  'Chế biến thực phẩm',
  'Cơ khí chế tạo',
  'Dệt may gia công',
  'Dịch vụ B2B',
  'Gỗ và nội thất',
  'Logistics và vận tải',
  'Nông sản và chế biến',
  'Phân phối dược phẩm',
  'Phân phối hàng tiêu dùng',
  'Xây dựng và MEP',
  'Ẩm thực và đồ uống',
]

const STEPS = ['Doanh nghiệp', 'Nhu cầu & hạn', 'Xác nhận'] as const
const TOKEN_RE = /^BIZ_[0-9A-F]{4}$/

interface FormState {
  token: string
  scope: ScopeCode
  segment: IntakeSegment
  industry: string
  need: string
  due: string
  note: string
}

const EMPTY: FormState = { token: '', scope: 'm', segment: 'sme', industry: '', need: '', due: addDaysIso(14), note: '' }
type Errors = Partial<Record<keyof FormState, string>>

const digits = (v: string): number => Number(v.replace(/\D/g, ''))

function validate(step: number, f: FormState): Errors {
  const e: Errors = {}
  if (step === 0) {
    if (!TOKEN_RE.test(f.token.trim().toUpperCase())) e.token = 'Mã cần có dạng BIZ_ và 4 ký tự hex, ví dụ BIZ_7F3A.'
    if (!f.industry) e.industry = 'Vui lòng chọn ngành.'
  }
  if (step === 1) {
    const n = digits(f.need)
    if (!n || n <= 0) e.need = 'Nhập nhu cầu vốn lớn hơn 0.'
    else if (n > 500_000_000_000) e.need = 'Nhu cầu vốn tối đa 500 tỷ đồng.'
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.due)) e.due = 'Chọn hạn xử lý hợp lệ.'
    else if (f.due < SNAPSHOT_DATE) e.due = `Hạn xử lý không được trước ngày dữ liệu ${formatDate(SNAPSHOT_DATE)}.`
    if (f.note.length > 300) e.note = 'Ghi chú tối đa 300 ký tự.'
  }
  return e
}

function Field({ id, label, error, hint, children }: { id: string; label: string; error: string | undefined; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !error ? <p className="text-xs text-fg-muted">{hint}</p> : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}

export function IntakeWizard({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: (caseId: string) => void }) {
  const [step, setStep] = useState(0)
  const [form, setForm] = useState<FormState>(EMPTY)
  const [errors, setErrors] = useState<Errors>({})
  const [submitting, setSubmitting] = useState(false)

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => {
    setForm((f) => ({ ...f, [k]: v }))
    setErrors((e) => ({ ...e, [k]: undefined }))
  }

  const close = (o: boolean) => {
    onOpenChange(o)
    if (!o) {
      setStep(0)
      setForm(EMPTY)
      setErrors({})
      setSubmitting(false)
    }
  }

  const next = () => {
    const e = validate(step, form)
    setErrors(e)
    if (Object.keys(e).length === 0) setStep((s) => s + 1)
  }

  const submit = () => {
    const e = { ...validate(0, form), ...validate(1, form) }
    if (Object.keys(e).length > 0) {
      setErrors(e)
      setStep(Object.keys(validate(0, form)).length > 0 ? 0 : 1)
      return
    }
    setSubmitting(true)
    const res = useCaseStore.getState().createIntake({
      businessToken: form.token,
      scope: form.scope,
      segment: form.segment,
      industry: form.industry,
      needEstimateVnd: digits(form.need),
      dueDate: form.due,
      note: form.note.trim(),
    })
    setSubmitting(false)
    if (!res.ok) {
      toast.error('Chưa tạo được hồ sơ', res.error)
      return
    }
    toast.success('Đã tạo hồ sơ', `${res.caseId} đã vào cột "Mới phát hiện".`)
    close(false)
    onCreated(res.caseId)
  }

  const needNumber = digits(form.need)

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-lg">
        <form
          noValidate
          onSubmit={(ev) => {
            ev.preventDefault()
            if (step < 2) next()
            else submit()
          }}
          className="space-y-5"
        >
          <DialogHeader>
            <DialogTitle>Tạo hồ sơ mới</DialogTitle>
            <DialogDescription>
              Bước {step + 1}/3: {STEPS[step]}
            </DialogDescription>
          </DialogHeader>

          <ol className="flex items-center gap-2" aria-label="Các bước">
            {STEPS.map((label, i) => (
              <li key={label} aria-current={i === step ? 'step' : undefined} className="flex flex-1 items-center gap-2">
                <span
                  className={cn(
                    'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                    i < step ? 'bg-accent text-accent-fg' : i === step ? 'border-2 border-accent text-accent' : 'border border-border-strong text-fg-muted',
                  )}
                >
                  {i < step ? <Check aria-hidden className="size-3.5" /> : i + 1}
                </span>
                <span className={cn('hidden truncate text-xs sm:inline', i === step ? 'font-semibold text-fg' : 'text-fg-muted')}>{label}</span>
              </li>
            ))}
          </ol>

          {step === 0 ? (
            <div className="space-y-4">
              <Field id="in-token" label="Mã doanh nghiệp (đã che)" error={errors.token} hint="Dạng BIZ_ cộng 4 ký tự hex. Không nhập tên hay mã số thuế thật.">
                <Input
                  id="in-token"
                  value={form.token}
                  onChange={(e) => set('token', e.target.value.toUpperCase())}
                  placeholder="BIZ_7F3A"
                  className="font-mono"
                  aria-invalid={errors.token ? true : undefined}
                  aria-describedby={errors.token ? 'in-token-error' : undefined}
                  autoFocus
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field id="in-scope" label="Phạm vi tư vấn" error={undefined}>
                  <Select value={form.scope} onValueChange={(v) => set('scope', v as ScopeCode)}>
                    <SelectTrigger id="in-scope">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="m">Thị trường</SelectItem>
                      <SelectItem value="v">VPBank</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field id="in-segment" label="Nhóm khách hàng" error={undefined}>
                  <Select value={form.segment} onValueChange={(v) => set('segment', v as IntakeSegment)}>
                    <SelectTrigger id="in-segment">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sme">Doanh nghiệp SME</SelectItem>
                      <SelectItem value="hkd">Hộ kinh doanh</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </div>
              <Field id="in-industry" label="Ngành" error={errors.industry}>
                <Select value={form.industry} onValueChange={(v) => set('industry', v)}>
                  <SelectTrigger id="in-industry" aria-invalid={errors.industry ? true : undefined}>
                    <SelectValue placeholder="Chọn ngành" />
                  </SelectTrigger>
                  <SelectContent>
                    {INDUSTRIES.map((i) => (
                      <SelectItem key={i} value={i}>
                        {i}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
          ) : null}

          {step === 1 ? (
            <div className="space-y-4">
              <Field id="in-need" label="Nhu cầu vốn ước tính (VND)" error={errors.need} hint={needNumber > 0 ? formatVnd(needNumber, { compact: true }) : 'Ví dụ 1.200.000.000'}>
                <Input
                  id="in-need"
                  inputMode="numeric"
                  value={form.need}
                  onChange={(e) => {
                    const n = digits(e.target.value)
                    set('need', n > 0 ? new Intl.NumberFormat('vi-VN').format(n) : '')
                  }}
                  className="font-figure tabular-nums"
                  aria-invalid={errors.need ? true : undefined}
                  aria-describedby={errors.need ? 'in-need-error' : undefined}
                  autoFocus
                />
              </Field>
              <Field id="in-due" label="Hạn xử lý" error={errors.due}>
                <Input id="in-due" type="date" min={SNAPSHOT_DATE} value={form.due} onChange={(e) => set('due', e.target.value)} aria-invalid={errors.due ? true : undefined} aria-describedby={errors.due ? 'in-due-error' : undefined} />
              </Field>
              <Field id="in-note" label="Ghi chú (không bắt buộc)" error={errors.note} hint={`${form.note.length}/300 ký tự`}>
                <Textarea id="in-note" value={form.note} onChange={(e) => set('note', e.target.value)} className="min-h-20" />
              </Field>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-4">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-card border border-border-subtle bg-surface p-4 text-sm">
                <div>
                  <dt className="text-2xs text-fg-muted">Mã doanh nghiệp</dt>
                  <dd className="font-mono font-semibold">{form.token.trim().toUpperCase()}</dd>
                </div>
                <div>
                  <dt className="text-2xs text-fg-muted">Phạm vi</dt>
                  <dd>{form.scope === 'v' ? 'VPBank' : 'Nhiều ngân hàng'}</dd>
                </div>
                <div>
                  <dt className="text-2xs text-fg-muted">Nhóm khách hàng</dt>
                  <dd>{form.segment === 'hkd' ? 'Hộ kinh doanh' : 'Doanh nghiệp SME'}</dd>
                </div>
                <div>
                  <dt className="text-2xs text-fg-muted">Ngành</dt>
                  <dd>{form.industry}</dd>
                </div>
                <div>
                  <dt className="text-2xs text-fg-muted">Nhu cầu ước tính</dt>
                  <dd className="font-figure tabular-nums">{formatVnd(needNumber)}</dd>
                </div>
                <div>
                  <dt className="text-2xs text-fg-muted">Hạn xử lý</dt>
                  <dd className="font-figure tabular-nums">{formatDate(form.due)}</dd>
                </div>
                {form.note.trim() ? (
                  <div className="col-span-2">
                    <dt className="text-2xs text-fg-muted">Ghi chú</dt>
                    <dd className="whitespace-pre-line">{form.note.trim()}</dd>
                  </div>
                ) : null}
              </dl>
              <AdvisoryNotice compact />
            </div>
          ) : null}

          <DialogFooter>
            {step > 0 ? (
              <Button type="button" variant="outline" onClick={() => setStep((s) => s - 1)}>
                Quay lại
              </Button>
            ) : (
              <Button type="button" variant="outline" onClick={() => close(false)}>
                Huỷ
              </Button>
            )}
            {step < 2 ? (
              <Button type="submit" variant="accent">
                Tiếp tục
              </Button>
            ) : (
              <Button type="submit" variant="accent" loading={submitting}>
                Tạo hồ sơ
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
