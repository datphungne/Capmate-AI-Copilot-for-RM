import { useId, useState, type ComponentProps, type ReactNode } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Input, Label } from '@/components/ui'
import { cn } from '@/lib/utils'

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function emailIssue(v: string): string | null {
  if (v.trim() === '') return 'Nhập email công việc'
  if (!EMAIL_RE.test(v.trim())) return 'Email chưa đúng định dạng'
  return null
}

/** Only same-app paths under /app are accepted as post-login targets. */
export function safeNext(raw: string | null): string | null {
  if (!raw) return null
  return /^\/app(\/[\w\-./]*)?$/.test(raw) ? raw : null
}

export function maskEmail(email: string): string {
  const [name = '', domain = ''] = email.trim().split('@')
  const head = name.slice(0, Math.min(2, name.length))
  return `${head}${'*'.repeat(Math.max(3, name.length - head.length))}@${domain}`
}

export function AuthHeading({ title, text }: { title: string; text: ReactNode }) {
  return (
    <div>
      <h1 className="text-3xl font-display text-fg">{title}</h1>
      <p className="mt-2 text-sm text-fg-muted">{text}</p>
    </div>
  )
}

interface FieldProps {
  label: string
  error?: string | null | undefined
  hint?: string
  children: (props: { id: string; 'aria-invalid': boolean; 'aria-describedby': string | undefined }) => ReactNode
  className?: string
}

/** Label + control + hint + inline error, wired with aria-describedby and aria-invalid. */
export function Field({ label, error, hint, children, className }: FieldProps) {
  const id = useId()
  const errId = `${id}-err`
  const hintId = `${id}-hint`
  const describedBy = [error ? errId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': describedBy })}
      {hint && !error ? (
        <p id={hintId} className="text-xs text-fg-subtle">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errId} className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}

export function PasswordInput({ className, ...props }: Omit<ComponentProps<'input'>, 'type'>) {
  const [shown, setShown] = useState(false)
  return (
    <div className="relative">
      <Input {...props} type={shown ? 'text' : 'password'} className={cn('pr-11', className)} />
      <button
        type="button"
        aria-pressed={shown}
        aria-label={shown ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
        onClick={() => setShown((s) => !s)}
        className="absolute right-1 top-1 grid size-8 place-items-center rounded-badge text-fg-muted transition-colors hover:text-fg"
      >
        {shown ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
      </button>
    </div>
  )
}

export function FormAlert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-input border border-danger/40 bg-danger-soft px-3 py-2 text-sm text-danger">
      {children}
    </p>
  )
}
