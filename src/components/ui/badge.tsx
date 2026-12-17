import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

export const badgeVariants = cva(
  'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold',
  {
    variants: {
      variant: {
        neutral: 'bg-surface-sunken text-fg',
        secondary: 'bg-secondary-soft text-secondary-soft-fg',
        accent: 'bg-accent-soft text-accent-soft-fg',
        success: 'bg-success-soft text-success',
        warning: 'bg-warning-soft text-warning',
        danger: 'bg-danger-soft text-danger',
        info: 'bg-info-soft text-info',
        p1: 'bg-p1-soft text-p1',
        p2: 'bg-p2-soft text-p2',
        p3: 'bg-p3-soft text-p3',
        'tier-a': 'bg-tier-a-soft text-tier-a',
        'tier-b': 'bg-tier-b-soft text-tier-b',
        'tier-c': 'bg-tier-c-soft text-tier-c',
        outline: 'border border-border-strong text-fg',
      },
    },
    defaultVariants: { variant: 'neutral' },
  },
)

export type BadgeProps = ComponentProps<'span'> & VariantProps<typeof badgeVariants>

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}
