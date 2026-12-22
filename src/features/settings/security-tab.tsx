import { Check, KeyRound, LaptopMinimal, LogOut, Minus, RotateCcw, Smartphone } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { ConfirmDialog } from '@/components/shared'
import { Badge, Button, Input, toast } from '@/components/ui'
import { NAV_LABELS, ROLE_CONFIG, type RolePermissions } from '@/data/roles'
import { useShellUi } from '@/features/shell/shell-store'
import { cn } from '@/lib/utils'
import { passwordIssue, useAuthStore } from '@/store/authStore'
import { changePassword } from '@/lib/auth-api'
import { useProfileStore } from './profile-store'
import { Field, SettingsSection } from './settings-ui'

const PERMISSION_LABELS: Readonly<Record<keyof RolePermissions, string>> = {
  canTriage: 'Chạy quét và phân loại danh sách ưu tiên',
  canManageCases: 'Tạo hồ sơ, chuyển trạng thái, phân công, ghi chú',
  canEditDraft: 'Chỉnh bản nháp khuyến nghị',
  canRelease: 'Ký duyệt và gửi khuyến nghị cho khách',
  canReturnCase: 'Trả lại hồ sơ để làm rõ',
  canExportPack: 'Tải bộ hồ sơ vay',
  canSeeAudit: 'Xem nhật ký kiểm toán',
  canEditRules: 'Cấu hình quy tắc',
  canManageConsent: 'Quản lý đồng ý chia sẻ dữ liệu của doanh nghiệp mình',
  canUploadDocuments: 'Tải chứng từ lên',
  canRunWhatIf: 'Chạy mô phỏng thử tình huống',
  ownBusinessOnly: 'Chỉ thấy doanh nghiệp của mình',
}

interface Strength {
  score: 0 | 1 | 2 | 3 | 4
  label: string
}

export function passwordStrength(pw: string): Strength {
  if (pw.length === 0) return { score: 0, label: 'Chưa nhập' }
  let n = 0
  if (pw.length >= 8) n++
  if (/[A-Za-z]/.test(pw) && /\d/.test(pw)) n++
  if (pw.length >= 12) n++
  if (/[A-Z]/.test(pw) && /[^A-Za-z0-9]/.test(pw)) n++
  const score = Math.max(1, n) as 1 | 2 | 3 | 4
  return { score, label: ['', 'Yếu', 'Trung bình', 'Khá', 'Mạnh'][score] ?? '' }
}

const SEGMENT_TONE = ['', 'bg-danger', 'bg-warning', 'bg-info', 'bg-success'] as const

function StrengthMeter({ password }: { password: string }) {
  const { score, label } = passwordStrength(password)
  return (
    <div className="space-y-1" role="meter" aria-label="Độ mạnh mật khẩu" aria-valuemin={0} aria-valuemax={4} aria-valuenow={score} aria-valuetext={label}>
      <div className="flex gap-1" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={cn('h-1.5 flex-1 rounded-full', i <= score ? SEGMENT_TONE[score] : 'bg-sunken')} />
        ))}
      </div>
      <p className="text-xs text-fg-muted">Độ mạnh: {label}</p>
    </div>
  )
}

function PasswordForm() {
  const user = useAuthStore((s) => s.user)
  const markChanged = useProfileStore((s) => s.markPasswordChanged)
  const changedAt = useProfileStore((s) => s.passwordChangedAt)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)

  const errors = useMemo(
    () => ({
      current: current.length === 0 ? 'Nhập mật khẩu hiện tại' : null,
      next: passwordIssue(next) ?? (next === current && next ? 'Mật khẩu mới cần khác mật khẩu hiện tại' : null),
      confirm: confirm !== next ? 'Mật khẩu nhập lại chưa khớp' : null,
    }),
    [current, next, confirm],
  )

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
    if (errors.current || errors.next || errors.confirm || !user) return
    setSaving(true)
    setServerError(null)
    const result = await changePassword(user.email, current, next)
    setSaving(false)
    if (!result.ok) {
      setServerError(result.error)
      return
    }
    markChanged()
    setCurrent('')
    setNext('')
    setConfirm('')
    setSubmitted(false)
    toast.success('Đã ghi nhận đổi mật khẩu')
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid max-w-md gap-4">
      {serverError ? <p role="alert" className="text-sm text-danger">{serverError}</p> : null}
      <Field id="pw-current" label="Mật khẩu hiện tại" error={submitted ? errors.current : null}>
        <Input id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} aria-invalid={submitted && !!errors.current} />
      </Field>
      <Field id="pw-new" label="Mật khẩu mới" error={submitted || next ? errors.next : null} hint="Ít nhất 8 ký tự, gồm chữ và số.">
        <Input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} aria-invalid={submitted && !!errors.next} />
      </Field>
      <StrengthMeter password={next} />
      <Field id="pw-confirm" label="Nhập lại mật khẩu mới" error={submitted ? errors.confirm : null}>
        <Input id="pw-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={submitted && !!errors.confirm} />
      </Field>
      <div className="space-y-2">
        <Button type="submit" variant="accent" loading={saving}>
          <KeyRound aria-hidden />
          Đổi mật khẩu
        </Button>
        <p className="text-xs text-fg-muted">
          Mật khẩu được cập nhật trên máy chủ.
          {changedAt ? ` Lần ghi nhận gần nhất: ${changedAt.slice(8, 10)}/${changedAt.slice(5, 7)}/${changedAt.slice(0, 4)}.` : ''}
        </p>
      </div>
    </form>
  )
}

export function SecurityTab() {
  const role = useAuthStore((s) => s.role)
  const sessions = useProfileStore((s) => s.sessions)
  const signOutOthers = useProfileStore((s) => s.signOutOthers)
  const setResetOpen = useShellUi((s) => s.setResetOpen)
  const [confirmOthers, setConfirmOthers] = useState(false)
  if (!role) return null
  const cfg = ROLE_CONFIG[role]
  const keys = Object.keys(PERMISSION_LABELS) as (keyof RolePermissions)[]
  const others = sessions.filter((s) => !s.current).length

  return (
    <div className="space-y-5">
      <SettingsSection title="Quyền của vai trò" description={cfg.description}>
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <Badge variant="info">{cfg.label}</Badge>
          <span className="text-fg-muted">Trang được mở:</span>
          {cfg.nav.map((k) => (
            <Badge key={k} variant="neutral">
              {NAV_LABELS[k]}
            </Badge>
          ))}
        </div>
        <ul className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
          {keys.map((k) => {
            const on = cfg.permissions[k]
            return (
              <li key={k} className="flex items-start gap-2 py-1.5 text-sm">
                {on ? <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success" /> : <Minus aria-hidden className="mt-0.5 size-4 shrink-0 text-fg-subtle" />}
                <span className={on ? 'text-fg' : 'text-fg-muted'}>
                  {PERMISSION_LABELS[k]}
                  <span className="sr-only">{on ? ': được phép' : ': không có'}</span>
                </span>
              </li>
            )
          })}
        </ul>
      </SettingsSection>

      <SettingsSection title="Đổi mật khẩu">
        <PasswordForm />
      </SettingsSection>

      <SettingsSection
        title="Phiên đăng nhập"
        description="Các thiết bị đang đăng nhập tài khoản này."
      >
        <ul className="divide-y divide-border-subtle">
          {sessions.map((s) => {
            const Icon = s.device.startsWith('Điện thoại') ? Smartphone : LaptopMinimal
            return (
              <li key={s.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <Icon aria-hidden className="size-5 shrink-0 text-fg-muted" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-fg">{s.device}</p>
                  <p className="truncate text-xs text-fg-muted">
                    {s.place} · <span className="font-figure tabular-nums">{s.lastActive}</span>
                  </p>
                </div>
                {s.current ? <Badge variant="success">Thiết bị này</Badge> : null}
              </li>
            )
          })}
        </ul>
        <div className="mt-4">
          <Button variant="outline" disabled={others === 0} onClick={() => setConfirmOthers(true)}>
            <LogOut aria-hidden />
            Đăng xuất thiết bị khác
          </Button>
          {others === 0 ? <p className="mt-2 text-xs text-fg-muted">Không còn thiết bị nào khác.</p> : null}
        </div>
      </SettingsSection>

      <SettingsSection tone="danger" title="Khôi phục dữ liệu demo" description="Đưa hồ sơ, đồng ý dữ liệu, nhật ký, thông báo và tuỳ chọn về trạng thái ban đầu.">
        <Button variant="danger" onClick={() => setResetOpen(true)}>
          <RotateCcw aria-hidden />
          Khôi phục dữ liệu demo
        </Button>
      </SettingsSection>

      <ConfirmDialog
        open={confirmOthers}
        onOpenChange={setConfirmOthers}
        title="Đăng xuất các thiết bị khác?"
        description={`${others} thiết bị sẽ phải đăng nhập lại. Phiên hiện tại được giữ.`}
        confirmLabel="Đăng xuất"
        destructive
        onConfirm={() => {
          signOutOthers()
          toast.success('Đã đăng xuất thiết bị khác')
        }}
      />
    </div>
  )
}
