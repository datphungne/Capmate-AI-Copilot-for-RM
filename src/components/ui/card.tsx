import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

export const cardVariants = cva('rounded-card text-fg', {
  variants: {
    variant: {
      /* default: white card with a hairline border, depth without heavy shadow */
      raised: 'border border-border-subtle bg-surface-raised shadow-card',
      /* nested panel inside a card */
      flat: 'border border-border-subtle bg-surface',
      sunken: 'border border-transparent bg-surface-sunken',
      /* highlighted card: soft emerald tint instead of a solid dark block */
      deep: 'border border-accent-line bg-accent-soft text-fg',
    },
  },
  defaultVariants: { variant: 'raised' },
})

export function Card({ className, variant, ...props }: ComponentProps<'div'> & VariantProps<typeof cardVariants>) {
  return <div className={cn(cardVariants({ variant }), className)} {...props} />
}

export function CardHeader({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('flex flex-col gap-1 p-6 pb-3', className)} {...props} />
}

export function CardTitle({ className, ...props }: ComponentProps<'h3'>) {
  return <h3 className={cn('text-base font-semibold tracking-tight', className)} {...props} />
}

export function CardDescription({ className, ...props }: ComponentProps<'p'>) {
  return <p className={cn('text-sm text-fg-muted', className)} {...props} />
}

export function CardContent({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('p-6 pt-2', className)} {...props} />
}

export function CardFooter({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('flex items-center gap-2 p-6 pt-0', className)} {...props} />
}

/** Classes for cards that act as links or buttons: calm border + faint shadow on hover/focus, 150ms. */
export const cardInteractive =
  'transition-[box-shadow,border-color] duration-150 ease-out hover:border-border-default hover:shadow-sm focus-visible:border-border-default focus-visible:shadow-sm motion-reduce:transition-none'
