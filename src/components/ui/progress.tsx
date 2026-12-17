import type { ComponentProps } from 'react'
import { Progress as ProgressPrimitive } from 'radix-ui'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const indicatorVariants = cva('h-full w-full flex-1 transition-transform duration-300 ease-out-expo', {
  variants: {
    tone: {
      secondary: 'bg-secondary',
      accent: 'bg-accent',
      success: 'bg-success',
      warning: 'bg-warning',
      danger: 'bg-danger',
    },
  },
  defaultVariants: { tone: 'secondary' },
})

export function Progress({
  className,
  value,
  tone,
  ...props
}: ComponentProps<typeof ProgressPrimitive.Root> & VariantProps<typeof indicatorVariants>) {
  const pct = Math.min(100, Math.max(0, value ?? 0))
  return (
    <ProgressPrimitive.Root
      value={pct}
      className={cn('relative h-2 w-full overflow-hidden rounded-full bg-surface-sunken ring-1 ring-border-subtle', className)}
      {...props}
    >
      <ProgressPrimitive.Indicator
        className={indicatorVariants({ tone })}
        style={{ transform: `translateX(-${100 - pct}%)` }}
      />
    </ProgressPrimitive.Root>
  )
}
