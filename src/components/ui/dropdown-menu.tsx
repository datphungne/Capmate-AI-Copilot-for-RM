import type { ComponentProps } from 'react'
import { DropdownMenu as Primitive } from 'radix-ui'
import { Check, ChevronRight, Circle } from 'lucide-react'
import { cn } from '@/lib/utils'

export const DropdownMenu = Primitive.Root
export const DropdownMenuTrigger = Primitive.Trigger
export const DropdownMenuGroup = Primitive.Group
export const DropdownMenuPortal = Primitive.Portal
export const DropdownMenuSub = Primitive.Sub
export const DropdownMenuRadioGroup = Primitive.RadioGroup

const itemBase =
  'relative flex cursor-default select-none items-center gap-2 rounded-badge px-2 py-2 text-sm outline-none transition-colors data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-surface-sunken [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*="size-"])]:size-4'

const contentBase =
  'z-50 min-w-[10rem] overflow-hidden rounded-card border border-border-subtle bg-surface-raised p-1 text-fg shadow-lg data-[state=open]:animate-zoom-in data-[state=closed]:animate-zoom-out'

export function DropdownMenuContent({ className, sideOffset = 6, ...props }: ComponentProps<typeof Primitive.Content>) {
  return (
    <Primitive.Portal>
      <Primitive.Content sideOffset={sideOffset} className={cn(contentBase, className)} {...props} />
    </Primitive.Portal>
  )
}

export function DropdownMenuSubTrigger({ className, inset, children, ...props }: ComponentProps<typeof Primitive.SubTrigger> & { inset?: boolean }) {
  return (
    <Primitive.SubTrigger className={cn(itemBase, 'data-[state=open]:bg-surface-sunken', inset && 'pl-8', className)} {...props}>
      {children}
      <ChevronRight aria-hidden className="ml-auto" />
    </Primitive.SubTrigger>
  )
}

export function DropdownMenuSubContent({ className, ...props }: ComponentProps<typeof Primitive.SubContent>) {
  return (
    <Primitive.Portal>
      <Primitive.SubContent className={cn(contentBase, className)} {...props} />
    </Primitive.Portal>
  )
}

export function DropdownMenuItem({ className, inset, destructive, ...props }: ComponentProps<typeof Primitive.Item> & { inset?: boolean; destructive?: boolean }) {
  return <Primitive.Item className={cn(itemBase, inset && 'pl-8', destructive && 'text-danger data-[highlighted]:bg-danger-soft', className)} {...props} />
}

export function DropdownMenuCheckboxItem({ className, children, checked, ...props }: ComponentProps<typeof Primitive.CheckboxItem>) {
  return (
    <Primitive.CheckboxItem className={cn(itemBase, 'pl-8', className)} checked={checked} {...props}>
      <span className="absolute left-2 flex size-4 items-center justify-center">
        <Primitive.ItemIndicator>
          <Check aria-hidden className="size-4" />
        </Primitive.ItemIndicator>
      </span>
      {children}
    </Primitive.CheckboxItem>
  )
}

export function DropdownMenuRadioItem({ className, children, ...props }: ComponentProps<typeof Primitive.RadioItem>) {
  return (
    <Primitive.RadioItem className={cn(itemBase, 'pl-8', className)} {...props}>
      <span className="absolute left-2 flex size-4 items-center justify-center">
        <Primitive.ItemIndicator>
          <Circle aria-hidden className="size-2 fill-current" />
        </Primitive.ItemIndicator>
      </span>
      {children}
    </Primitive.RadioItem>
  )
}

export function DropdownMenuLabel({ className, inset, ...props }: ComponentProps<typeof Primitive.Label> & { inset?: boolean }) {
  return <Primitive.Label className={cn('px-2 py-1.5 text-xs font-semibold text-fg-subtle', inset && 'pl-8', className)} {...props} />
}

export function DropdownMenuSeparator({ className, ...props }: ComponentProps<typeof Primitive.Separator>) {
  return <Primitive.Separator className={cn('-mx-1 my-1 h-px bg-border-subtle', className)} {...props} />
}

export function DropdownMenuShortcut({ className, ...props }: ComponentProps<'span'>) {
  return <span className={cn('ml-auto font-mono text-2xs tracking-wide text-fg-subtle', className)} {...props} />
}
