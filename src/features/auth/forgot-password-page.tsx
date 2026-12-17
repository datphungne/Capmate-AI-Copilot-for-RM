import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ArrowLeft, MailCheck } from 'lucide-react'
import { Button, Input, toast } from '@/components/ui'
import { simulateLatency } from '@/lib/demo'
import { useAuthStore } from '@/store/authStore'
import { AuthHeading, emailIssue, Field, FormAlert, maskEmail } from './auth-ui'

const RESEND_SECONDS = 30

type View = { kind: 'form' } | { kind: 'sent'; email: string }

export function ForgotPasswordPage() {
  const requestReset = useAuthStore((s) => s.requestPasswordReset)
  const [view, setView] = useState<View>({ kind: 'form' })
  const [email, setEmail] = useState('')
  const [touched, setTouched] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [left, setLeft] = useState(0)

  useEffect(() => {
    if (left <= 0) return
    const t = window.setTimeout(() => setLeft((n) => n - 1), 1000)
    return () => window.clearTimeout(t)
  }, [left])

  const send = useCallback(
    async (target: string, resend: boolean) => {
      setLoading(true)
      setError(null)
      await simulateLatency(500)
      const res = requestReset(target)
      setLoading(false)
      if (!res.ok) {
        setError(res.error)
        return
      }
      setView({ kind: 'sent', email: target.trim() })
      setLeft(RESEND_SECONDS)
      if (resend) toast.success('Đã gửi lại liên kết', maskEmail(target))
    },
    [requestReset],
  )

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    setTouched(true)
    if (emailIssue(email)) return
    void send(email, false)
  }

  if (view.kind === 'sent') {
    return (
      <div className="space-y-6">
        <span className="grid size-12 place-items-center rounded-full bg-accent-soft text-accent-soft-fg">
          <MailCheck className="size-6" aria-hidden />
        </span>
        <AuthHeading
          title="Kiểm tra hộp thư"
          text={
            <>
              Nếu <span className="font-mono text-fg">{maskEmail(view.email)}</span> có tài khoản, liên kết đặt lại mật khẩu đã được gửi. Liên kết có hiệu lực trong 30 phút.
            </>
          }
        />
        {error ? <FormAlert>{error}</FormAlert> : null}
        <div className="space-y-2">
          <Button type="button" variant="outline" size="lg" className="w-full" disabled={left > 0} loading={loading} onClick={() => void send(view.email, true)}>
            {left > 0 ? `Gửi lại sau ${left} giây` : 'Gửi lại liên kết'}
          </Button>
          <p role="status" className="sr-only">
            {left > 0 ? `Có thể gửi lại sau ${left} giây` : 'Có thể gửi lại liên kết'}
          </p>
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            onClick={() => {
              setView({ kind: 'form' })
              setLeft(0)
            }}
          >
            Dùng email khác
          </Button>
        </div>
        <Link to="/login" className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent underline-offset-4 hover:underline">
          <ArrowLeft className="size-4" aria-hidden />
          Quay lại đăng nhập
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-8">
      <AuthHeading title="Quên mật khẩu" text="Nhập email công việc, CapMate sẽ gửi liên kết để đặt mật khẩu mới." />
      <form onSubmit={onSubmit} noValidate className="space-y-4" aria-label="Quên mật khẩu">
        {error ? <FormAlert>{error}</FormAlert> : null}
        <Field label="Email" error={touched ? emailIssue(email) : null}>
          {(a) => (
            <Input
              {...a}
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder="ten@capmate.vn"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => setTouched(true)}
            />
          )}
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          {loading ? 'Đang gửi' : 'Gửi liên kết đặt lại'}
        </Button>
      </form>
      <Link to="/login" className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent underline-offset-4 hover:underline">
        <ArrowLeft className="size-4" aria-hidden />
        Quay lại đăng nhập
      </Link>
    </div>
  )
}
