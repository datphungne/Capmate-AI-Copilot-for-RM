import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

export const badgeVariants = cva(
  'inline-flex items-center gap-1 whitespace-nowrap rounded-badge border px-2 py-0.5 text-xs font-semibold leading-5',
  {
    variants: {
      variant: {
        neutral: 'border-neutral-line bg-neutral-soft text-neutral',
        secondary: 'border-accent-line bg-accent-soft text-accent-soft-fg',
        accent: 'border-accent-line bg-accent-soft text-accent-soft-fg',
        success: 'border-success-line bg-success-soft text-success',
        warning: 'border-warning-line bg-warning-soft text-warning',
        danger: 'border-danger-line bg-danger-soft text-danger',
        info: 'border-info-line bg-info-soft text-info',
        p1: 'border-p1-line bg-p1-soft text-p1',
        p2: 'border-p2-line bg-p2-soft text-p2',
        p3: 'border-p3-line bg-p3-soft text-p3',
        'tier-a': 'border-tier-a-line bg-tier-a-soft text-tier-a',
        'tier-b': 'border-tier-b-line bg-tier-b-soft text-tier-b',
        'tier-c': 'border-tier-c-line bg-tier-c-soft text-tier-c',
        outline: 'border-border-default bg-surface-raised text-fg-muted',
      },
    },
    defaultVariants: { variant: 'neutral' },
  },
)

export type BadgeProps = ComponentProps<'span'> & VariantProps<typeof badgeVariants>

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}
