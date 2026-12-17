import type { ComponentProps } from 'react'
import { Collapsible as Primitive } from 'radix-ui'
import { cn } from '@/lib/utils'

export const Collapsible = Primitive.Root
export const CollapsibleTrigger = Primitive.Trigger

/** Content collapses by unmounting visually; no height animation (only transform/opacity may animate). */
export function CollapsibleContent({ className, ...props }: ComponentProps<typeof Primitive.Content>) {
  return <Primitive.Content className={cn('data-[state=open]:animate-fade-in', className)} {...props} />
}
