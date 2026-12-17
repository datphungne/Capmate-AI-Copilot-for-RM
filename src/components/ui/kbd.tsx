import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export function Kbd({ className, ...props }: ComponentProps<'kbd'>) {
  return (
    <kbd
      className={cn('inline-flex h-5 min-w-5 items-center justify-center rounded-badge border border-border-strong bg-surface-sunken px-1 font-mono text-2xs font-medium text-fg-muted', className)}
      {...props}
    />
  )
}
