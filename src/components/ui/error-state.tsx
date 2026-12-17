import type { ComponentProps, ReactNode } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from './button'

export type ErrorStateProps = Omit<ComponentProps<'div'>, 'title'> & {
  title?: string
  description?: ReactNode
  onRetry?: () => void
  retryLabel?: string
}

export function ErrorState({
  title = 'Không thể tải dữ liệu',
  description = 'Đã xảy ra lỗi. Vui lòng thử lại.',
  onRetry,
  retryLabel = 'Thử lại',
  className,
  ...props
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn('flex flex-col items-center justify-center gap-3 rounded-card border border-danger bg-danger-soft px-6 py-12 text-center', className)}
      {...props}
    >
      <AlertTriangle className="size-8 text-danger" aria-hidden="true" />
      <h3 className="text-lg font-semibold text-danger">{title}</h3>
      {description ? <p className="max-w-md text-sm text-fg">{description}</p> : null}
      {onRetry ? (
        <Button variant="outline" onClick={onRetry}>
          <RotateCcw aria-hidden="true" />
          {retryLabel}
        </Button>
      ) : null}
    </div>
  )
}
