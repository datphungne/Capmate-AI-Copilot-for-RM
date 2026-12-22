import type { ReactNode } from 'react'
import { useCallback, useState } from 'react'
import { CheckCircle2, ChevronDown, CircleDashed, CircleSlash, Eye, Info, ShieldCheck } from 'lucide-react'
import { useLocation } from 'react-router'
import { Card, Collapsible, CollapsibleContent, CollapsibleTrigger, Skeleton } from '@/components/ui'
import { FactChip } from '@/components/shared'
import { ADVISORY_NOTICE_TEXT } from '@/engine/wording'
import type { ScopeStatus } from '@/store/consentStore'
import type { Fact } from '@/engine/types'
import { cn } from '@/lib/utils'

/** Builds a `/app/portal/...` target that keeps the selected business (`?biz=`). */
export function usePortalTo(): (path: string) => { pathname: string; search: string } {
  const { search } = useLocation()
  return useCallback((path: string) => ({ pathname: `/app/portal${path}`, search }), [search])
}

export const STATUS_LABEL: Readonly<Record<ScopeStatus, string>> = {
  ACTIVE: 'Đang bật',
  NONE: 'Đang tắt',
  REVOKED: 'Đang tắt (đã thu hồi)',
}

/** Plain status text with an icon. Never colour only. */
export function ScopeStatusBadge({ status, className }: { status: ScopeStatus; className?: string }) {
  const Icon = status === 'ACTIVE' ? CheckCircle2 : status === 'REVOKED' ? CircleSlash : CircleDashed
  const tone = status === 'ACTIVE' ? 'text-green-800 dark:text-success' : status === 'REVOKED' ? 'text-danger' : 'text-fg-muted'
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-sm font-semibold', tone, className)}>
      <Icon className="size-4" aria-hidden="true" />
      {STATUS_LABEL[status]}
    </span>
  )
}

/** Small, quiet provenance trigger. The details stay one tap away. */
export function SourceInfo({ fact, factId, label = 'Xem cách tính' }: { fact: Fact | undefined; factId?: string | undefined; label?: string }) {
  return (
    <FactChip
      fact={fact}
      id={factId}
      className="-m-2.5 size-11 justify-center rounded-full border-0 bg-transparent p-0 text-fg-subtle hover:bg-surface-sunken"
    >
      <Info className="size-4" aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </FactChip>
  )
}

interface KeyCardProps {
  label: string
  value: string
  sub?: ReactNode
  fact?: Fact | undefined
  factId?: string | undefined
  tone?: 'default' | 'danger'
}

/** One key number, one label, one short explanation. */
export function KeyCard({ label, value, sub, fact, factId, tone = 'default' }: KeyCardProps) {
  return (
    <Card className="min-w-0 p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-fg-muted">{label}</p>
        {fact || factId ? <SourceInfo fact={fact} factId={factId} /> : null}
      </div>
      <p className={cn('mt-2 break-words text-2xl font-semibold leading-tight tracking-tight tabular-nums', tone === 'danger' ? 'text-danger' : 'text-fg')}>{value}</p>
      {sub ? <p className="mt-1.5 text-sm leading-normal text-fg-muted">{sub}</p> : null}
    </Card>
  )
}

/** Short reassurance line under an important button. */
export function Helper({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('text-sm leading-normal text-fg-muted', className)}>{children}</p>
}

/** The mandatory advisory sentence, rendered once per screen in a quiet style. */
export function QuietAdvisory({ className }: { className?: string }) {
  return (
    <p role="note" className={cn('flex items-start gap-2 text-xs leading-normal text-fg-muted', className)}>
      <ShieldCheck className="mt-px size-3.5 shrink-0" aria-hidden="true" />
      <span>Chỉ để tham khảo, không phải quyết định cho vay. {ADVISORY_NOTICE_TEXT}.</span>
    </p>
  )
}

/** A card whose body is hidden until the user asks for it. */
export function DisclosureCard({
  title,
  hint,
  defaultOpen = false,
  children,
  id,
}: {
  title: string
  hint?: string
  defaultOpen?: boolean
  children: ReactNode
  id?: string
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <Card id={id}>
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger className="flex min-h-16 w-full items-center justify-between gap-3 rounded-card p-5 text-left transition-colors duration-150 hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <span className="min-w-0">
            <span className="block text-base font-semibold text-fg">{title}</span>
            {hint ? <span className="mt-0.5 block text-sm font-normal text-fg-muted">{hint}</span> : null}
          </span>
          <ChevronDown className={cn('size-5 shrink-0 text-fg-muted transition-transform duration-150 ease-out', open && 'rotate-180')} aria-hidden="true" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="space-y-5 border-t border-border-subtle p-5">{children}</div>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  )
}

export function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null
  return (
    <p id={id} role="alert" className="mt-1 text-sm font-medium text-danger">
      {message}
    </p>
  )
}

export function PortalSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-busy="true" aria-label="Đang tải dữ liệu">
      <Skeleton className="h-24 w-full" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
      </div>
      <Skeleton className="h-64 w-full" />
    </div>
  )
}

/** Shown to staff who preview the customer portal: controls are disabled and the reason is stated. */
export function ReadOnlyBanner({ action, role }: { action: string; role?: string | undefined }) {
  return (
    <p role="note" className="flex items-start gap-2 rounded-lg border border-border-default bg-surface-sunken p-3 text-sm leading-normal text-fg-muted">
      <Eye aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>
        {role ?? 'Vai trò này'} chỉ xem trước cổng khách hàng. Chỉ chủ doanh nghiệp mới được {action}; các nút liên quan đang tắt.
      </span>
    </p>
  )
}
