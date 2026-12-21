import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { Wand2 } from 'lucide-react'
import { Button, Checkbox, Input, Label, RadioGroup, RadioGroupItem, toast } from '@/components/ui'
import { DEMO_ACCOUNTS, ROLE_CONFIG, ROLES, type Role } from '@/data/roles'
import { loginAccount } from '@/lib/auth-api'
import { storageKey } from '@/lib/persist'
import { cn } from '@/lib/utils'
import { landingFor } from '@/features/shell/nav-model'
import { AuthHeading, emailIssue, Field, FormAlert, PasswordInput, safeNext } from './auth-ui'
import { useInitialLanding } from './use-auth-redirect'

const REMEMBER_KEY = storageKey('remember-email')

function readRemembered(): string {
  try {
    return window.localStorage.getItem(REMEMBER_KEY) ?? ''
  } catch {
    return ''
  }
}

function writeRemembered(email: string | null): void {
  try {
    if (email) window.localStorage.setItem(REMEMBER_KEY, email)
    else window.localStorage.removeItem(REMEMBER_KEY)
  } catch {
    /* storage unavailable: nothing to remember */
  }
}

function passwordIssueLogin(v: string): string | null {
  return v === '' ? 'Nhập mật khẩu' : null
}

function RoleSwitcher({ onFill, initialRole }: { onFill: (role: Role) => void; initialRole: Role }) {
  const [role, setRole] = useState<Role>(initialRole)
  const cfg = ROLE_CONFIG[role]
  return (
    <section aria-labelledby="demo-roles" className="space-y-3">
      <div>
        <h2 id="demo-roles" className="text-sm font-semibold text-fg">
          Chọn tài khoản demo
        </h2>
        <p className="mt-0.5 text-xs text-fg-muted">
          Chọn vai trò để điền email, sau đó nhập mật khẩu để đăng nhập.
        </p>
      </div>
      <RadioGroup value={role} onValueChange={(v) => setRole(v as Role)} aria-label="Chọn vai trò demo" className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {ROLES.map((r) => {
          const c = ROLE_CONFIG[r]
          const checked = r === role
          return (
            <label
              key={r}
              htmlFor={`role-${r}`}
              title={DEMO_ACCOUNTS[r].email}
              className={cn(
                'flex cursor-pointer items-center gap-2.5 rounded-input border px-3 py-2 transition-colors duration-150',
                r === 'rm' && 'sm:col-span-2',
                checked ? 'border-accent bg-accent-soft' : 'border-border bg-elevated hover:border-border-strong',
              )}
            >
              <RadioGroupItem id={`role-${r}`} value={r} />
              <span className="min-w-0 truncate text-sm font-semibold text-fg">{c.label}</span>
            </label>
          )
        })}
      </RadioGroup>
      <p className="rounded-input bg-sunken px-3 py-2 text-xs text-fg-muted">
        <span className="block font-mono text-fg">{DEMO_ACCOUNTS[role].email}</span>
        {cfg.description}
      </p>
      <div>
        <Button type="button" variant="outline" onClick={() => onFill(role)}>
          <Wand2 aria-hidden />
          Điền email
        </Button>
      </div>
    </section>
  )
}

export function LoginPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const demoRole = ROLES.find((role) => role === params.get('demo_role'))
  const landing = useInitialLanding()

  const [email, setEmail] = useState(() => demoRole ? DEMO_ACCOUNTS[demoRole].email : readRemembered())
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(() => readRemembered() !== '')
  const [touched, setTouched] = useState({ email: false, password: false })
  const [submitted, setSubmitted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [filled, setFilled] = useState<string | null>(null)

  if (landing) return <Navigate to={next ?? landing} replace />

  const emailErr = touched.email || submitted ? emailIssue(email) : null
  const passErr = touched.password || submitted ? passwordIssueLogin(password) : null

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitted(true)
    setFormError(null)
    if (emailIssue(email) || passwordIssueLogin(password)) return
    setLoading(true)
    const res = await loginAccount(email, password)
    setLoading(false)
    if (!res.ok) {
      setFormError(res.error)
      return
    }
    writeRemembered(remember ? email.trim() : null)
    toast.success('Đăng nhập thành công', `Xin chào ${res.user.name}.`)
    navigate(next ?? landingFor(res.user.role), { replace: true })
  }

  function fill(role: Role) {
    setEmail(DEMO_ACCOUNTS[role].email)
    setPassword('')
    setTouched({ email: false, password: false })
    setSubmitted(false)
    setFormError(null)
    setFilled(`Đã điền email ${ROLE_CONFIG[role].shortLabel}. Nhập mật khẩu để tiếp tục.`)
  }

  return (
    <div className="space-y-8">
      <AuthHeading
        title="Đăng nhập"
        text={
          <>
            Chưa có tài khoản?{' '}
            <Link to="/register" className="font-semibold text-accent underline-offset-4 hover:underline">
              Đăng ký
            </Link>
          </>
        }
      />
      <form onSubmit={onSubmit} noValidate className="space-y-4" aria-label="Đăng nhập">
        {formError ? <FormAlert>{formError}</FormAlert> : null}
        <Field label="Email" error={emailErr}>
          {(a) => (
            <Input
              {...a}
              type="email"
              autoComplete="username"
              inputMode="email"
              placeholder="ten@capmate.vn"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, email: true }))}
            />
          )}
        </Field>
        <Field label="Mật khẩu" error={passErr}>
          {(a) => (
            <PasswordInput
              {...a}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onBlur={() => setTouched((t) => ({ ...t, password: true }))}
            />
          )}
        </Field>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Checkbox id="remember" checked={remember} onCheckedChange={(v) => setRemember(v === true)} />
            <Label htmlFor="remember" className="cursor-pointer">
              Ghi nhớ email
            </Label>
          </div>
          <Link to="/forgot-password" className="text-sm font-semibold text-accent underline-offset-4 hover:underline">
            Quên mật khẩu?
          </Link>
        </div>
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          {loading ? 'Đang đăng nhập' : 'Đăng nhập'}
        </Button>
        <p role="status" className="min-h-4 text-xs text-accent">
          {filled}
        </p>
      </form>
      <div className="flex items-center gap-3" aria-hidden>
        <span className="h-px flex-1 bg-border" />
        <span className="text-xs text-fg-subtle">hoặc</span>
        <span className="h-px flex-1 bg-border" />
      </div>
      <RoleSwitcher onFill={fill} initialRole={demoRole ?? 'rm'} />
    </div>
  )
}
