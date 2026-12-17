import type { ReactNode } from 'react'
import { useCallback } from 'react'
import { CheckCircle2, CircleDashed, CircleSlash } from 'lucide-react'
import { useLocation } from 'react-router'
import { Badge, Skeleton } from '@/components/ui'
import { FactChip } from '@/components/shared'
import type { ScopeStatus } from '@/store/consentStore'
import type { Fact } from '@/engine/types'
import { cn } from '@/lib/utils'

/** Builds a `/portal/...` target that keeps the selected business (`?biz=`). */
export function usePortalTo(): (path: string) => { pathname: string; search: string } {
  const { search } = useLocation()
  return useCallback((path: string) => ({ pathname: `/portal${path}`, search }), [search])
}

export const STATUS_LABEL: Readonly<Record<ScopeStatus, string>> = {
  ACTIVE: 'Đang cho phép',
  NONE: 'Chưa cấp',
  REVOKED: 'Đã thu hồi',
}

export function ScopeStatusBadge({ status }: { status: ScopeStatus }) {
  if (status === 'ACTIVE')
    return (
      <Badge variant="success" className="text-sm">
        <CheckCircle2 className="size-3.5" aria-hidden="true" />
        {STATUS_LABEL.ACTIVE}
      </Badge>
    )
  if (status === 'REVOKED')
    return (
      <Badge variant="danger" className="text-sm">
        <CircleSlash className="size-3.5" aria-hidden="true" />
        {STATUS_LABEL.REVOKED}
      </Badge>
    )
  return (
    <Badge variant="neutral" className="text-sm">
      <CircleDashed className="size-3.5" aria-hidden="true" />
      {STATUS_LABEL.NONE}
    </Badge>
  )
}

interface MetricProps {
  label: string
  value: string
  fact: Fact | undefined
  factId?: string
  className?: string
  hint?: ReactNode
}

/** A number with its fact_id chip. */
export function Metric({ label, value, fact, factId, className, hint }: MetricProps) {
  return (
    <div className={cn('min-w-0 space-y-1', className)}>
      <p className="text-sm text-fg-muted">{label}</p>
      <p className="break-words text-2xl font-semibold tabular-nums text-fg">{value}</p>
      <div className="flex flex-wrap items-center gap-2">
        <FactChip fact={fact} id={factId} />
        {hint ? <span className="text-sm text-fg-muted">{hint}</span> : null}
      </div>
    </div>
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
      <Skeleton className="h-14 w-full" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Skeleton className="h-48" />
        <Skeleton className="h-48" />
      </div>
      <Skeleton className="h-64 w-full" />
    </div>
  )
}
