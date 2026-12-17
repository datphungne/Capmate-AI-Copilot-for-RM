import { useMemo, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { Button, Checkbox, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, toast } from '@/components/ui'
import { ROLE_CONFIG, type Role } from '@/data/roles'
import { simulateLatency } from '@/lib/demo'
import { cn } from '@/lib/utils'
import { passwordIssue, useAuthStore } from '@/store/authStore'
import { landingFor } from '@/features/shell/nav-model'
import { AuthHeading, emailIssue, Field, FormAlert, PasswordInput } from './auth-ui'
import { useInitialLanding } from './use-auth-redirect'

const BRANCHES = ['Trung tâm SME Hà Nội', 'Trung tâm SME TP.HCM', 'Trung tâm SME Đà Nẵng', 'Khối Thẩm định miền Bắc', 'Khối Quản trị rủi ro'] as const
const INTERNAL_ROLES: readonly Role[] = ['rm', 'credit', 'risk']

interface Strength {
  level: 0 | 1 | 2 | 3 | 4
  label: string
}

/** 0 = empty. Counts length steps and character variety. */
function passwordStrength(pw: string): Strength {
  if (pw === '') return { level: 0, label: 'Chưa nhập' }
  let points = 0
  if (pw.length >= 8) points++
  if (pw.length >= 12) points++
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) points++
  if (/\d/.test(pw) && /[A-Za-z]/.test(pw)) points++
  if (/[^A-Za-z0-9]/.test(pw)) points++
  const level = Math.max(1, Math.min(4, points)) as 1 | 2 | 3 | 4
  return { level, label: (['', 'Yếu', 'Trung bình', 'Khá', 'Mạnh'] as const)[level] }
}

const METER_TONE = ['', 'bg-danger', 'bg-warning', 'bg-accent', 'bg-success'] as const

function StrengthMeter({ password }: { password: string }) {
  const s = useMemo(() => passwordStrength(password), [password])
  return (
    <div
      role="meter"
      aria-label="Độ mạnh mật khẩu"
      aria-valuemin={0}
      aria-valuemax={4}
      aria-valuenow={s.level}
      aria-valuetext={s.label}
      className="mt-2 flex items-center gap-2"
    >
      <div className="flex flex-1 gap-1" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={cn('h-1.5 flex-1 rounded-full transition-colors duration-200', s.level >= i ? METER_TONE[s.level] : 'bg-sunken')} />
        ))}
      </div>
      <span className="w-20 text-right text-xs font-medium text-fg-muted">{s.label}</span>
    </div>
  )
}

interface Values {
  name: string
  email: string
  branch: string
  role: Role
  password: string
  confirm: string
  terms: boolean
}

type Errors = Partial<Record<keyof Values, string>>

function validate(v: Values): Errors {
  const e: Errors = {}
  if (v.name.trim().length < 2) e.name = 'Vui lòng nhập họ tên'
  const em = emailIssue(v.email)
  if (em) e.email = em
  if (!v.branch) e.branch = 'Chọn đơn vị công tác'
  const pw = v.password === '' ? 'Nhập mật khẩu' : passwordIssue(v.password)
  if (pw) e.password = pw
  if (v.confirm === '') e.confirm = 'Nhập lại mật khẩu'
  else if (v.confirm !== v.password) e.confirm = 'Mật khẩu nhập lại chưa khớp'
  if (!v.terms) e.terms = 'Cần đồng ý để tiếp tục'
  return e
}

export function RegisterPage() {
  const navigate = useNavigate()
  const landing = useInitialLanding()
  const register = useAuthStore((s) => s.register)
  const [v, setV] = useState<Values>({ name: '', email: '', branch: '', role: 'rm', password: '', confirm: '', terms: false })
  const [touched, setTouched] = useState<Partial<Record<keyof Values, boolean>>>({})
  const [submitted, setSubmitted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  if (landing) return <Navigate to={landing} replace />

  const errors = validate(v)
  const err = (k: keyof Values): string | undefined => (touched[k] || submitted ? errors[k] : undefined)
  const set = <K extends keyof Values>(k: K, val: Values[K]) => setV((p) => ({ ...p, [k]: val }))
  const blur = (k: keyof Values) => setTouched((t) => ({ ...t, [k]: true }))

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitted(true)
    setFormError(null)
    if (Object.keys(errors).length > 0) return
    setLoading(true)
    await simulateLatency(550)
    const res = register({ name: v.name, email: v.email, branch: v.branch, role: v.role, password: v.password })
    setLoading(false)
    if (!res.ok) {
      setFormError(res.error)
      return
    }
    toast.success('Đã tạo tài khoản', `Chào ${res.user.name}, bạn đã đăng nhập với vai trò ${ROLE_CONFIG[res.user.role].shortLabel}.`)
    navigate(landingFor(res.user.role), { replace: true })
  }

  return (
    <div className="space-y-8">
      <AuthHeading
        title="Tạo tài khoản"
        text={
          <>
            Đã có tài khoản?{' '}
            <Link to="/login" className="font-semibold text-accent underline-offset-4 hover:underline">
              Đăng nhập
            </Link>
          </>
        }
      />
      <form onSubmit={onSubmit} noValidate className="space-y-4" aria-label="Đăng ký">
        {formError ? <FormAlert>{formError}</FormAlert> : null}
        <Field label="Họ và tên" error={err('name')}>
          {(a) => <Input {...a} autoComplete="name" value={v.name} onChange={(e) => set('name', e.target.value)} onBlur={() => blur('name')} />}
        </Field>
        <Field label="Email công việc" error={err('email')}>
          {(a) => (
            <Input {...a} type="email" autoComplete="email" inputMode="email" placeholder="ten@capmate.vn" value={v.email} onChange={(e) => set('email', e.target.value)} onBlur={() => blur('email')} />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Đơn vị" error={err('branch')}>
            {({ id, ...a }) => (
              <Select value={v.branch} onValueChange={(x) => { set('branch', x); blur('branch') }}>
                <SelectTrigger id={id} {...a}>
                  <SelectValue placeholder="Chọn đơn vị" />
                </SelectTrigger>
                <SelectContent>
                  {BRANCHES.map((b) => (
                    <SelectItem key={b} value={b}>
                      {b}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
          <Field label="Vai trò" hint="Chủ doanh nghiệp được cấp qua cổng khách hàng.">
            {({ id, ...a }) => (
              <Select value={v.role} onValueChange={(x) => set('role', x as Role)}>
                <SelectTrigger id={id} {...a}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INTERNAL_ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLE_CONFIG[r].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
        </div>
        <div>
          <Field label="Mật khẩu" error={err('password')} hint="Ít nhất 8 ký tự, gồm cả chữ và số.">
            {(a) => <PasswordInput {...a} autoComplete="new-password" value={v.password} onChange={(e) => set('password', e.target.value)} onBlur={() => blur('password')} />}
          </Field>
          <StrengthMeter password={v.password} />
        </div>
        <Field label="Nhập lại mật khẩu" error={err('confirm')}>
          {(a) => <PasswordInput {...a} autoComplete="new-password" value={v.confirm} onChange={(e) => set('confirm', e.target.value)} onBlur={() => blur('confirm')} />}
        </Field>
        <div className="space-y-1.5">
          <div className="flex items-start gap-2">
            <Checkbox
              id="terms"
              checked={v.terms}
              aria-invalid={Boolean(err('terms'))}
              aria-describedby={err('terms') ? 'terms-err' : undefined}
              onCheckedChange={(c) => { set('terms', c === true); blur('terms') }}
              className="mt-0.5"
            />
            <Label htmlFor="terms" className="cursor-pointer font-normal leading-5">
              Tôi hiểu CapMate chỉ đưa ra tư vấn, dữ liệu khách hàng được ẩn danh và mọi thao tác được ghi nhật ký.
            </Label>
          </div>
          {err('terms') ? (
            <p id="terms-err" className="text-xs font-medium text-danger">
              {err('terms')}
            </p>
          ) : null}
        </div>
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          {loading ? 'Đang tạo tài khoản' : 'Tạo tài khoản'}
        </Button>
      </form>
    </div>
  )
}
