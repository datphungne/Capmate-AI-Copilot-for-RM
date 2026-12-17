import type { ComponentProps } from 'react'
import { Avatar as Primitive } from 'radix-ui'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

export const avatarVariants = cva('relative inline-flex shrink-0 select-none overflow-hidden rounded-full', {
  variants: { size: { sm: 'size-7 text-xs', md: 'size-9 text-sm', lg: 'size-12 text-base' } },
  defaultVariants: { size: 'md' },
})

export function Avatar({ className, size, ...props }: ComponentProps<typeof Primitive.Root> & VariantProps<typeof avatarVariants>) {
  return <Primitive.Root className={cn(avatarVariants({ size }), className)} {...props} />
}

export function AvatarImage({ className, ...props }: ComponentProps<typeof Primitive.Image>) {
  return <Primitive.Image className={cn('aspect-square size-full object-cover', className)} {...props} />
}

export function AvatarFallback({ className, ...props }: ComponentProps<typeof Primitive.Fallback>) {
  return (
    <Primitive.Fallback
      className={cn('flex size-full items-center justify-center bg-accent-soft font-semibold text-accent-soft-fg', className)}
      {...props}
    />
  )
}

/** Up to two initials from a Vietnamese full name ("Trần Minh Khoa" -> "TK"). */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const first = parts[0] ?? ''
  const last = parts[parts.length - 1] ?? ''
  return (parts.length === 1 ? first.slice(0, 2) : `${first.charAt(0)}${last.charAt(0)}`).toUpperCase()
}
