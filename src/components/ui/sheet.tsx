import type { ComponentProps } from 'react'
import { Dialog as SheetPrimitive } from 'radix-ui'
import { cva, type VariantProps } from 'class-variance-authority'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { DialogOverlay } from './dialog'

export const Sheet = SheetPrimitive.Root
export const SheetTrigger = SheetPrimitive.Trigger
export const SheetClose = SheetPrimitive.Close

export const sheetVariants = cva(
  'fixed z-50 flex flex-col gap-4 bg-surface-raised p-6 text-fg shadow-xl',
  {
    variants: {
      side: {
        right: 'inset-y-0 right-0 h-full w-[min(32rem,92vw)] border-l border-border-subtle data-[state=open]:animate-slide-in-right data-[state=closed]:animate-slide-out-right',
        left: 'inset-y-0 left-0 h-full w-[min(32rem,92vw)] border-r border-border-subtle data-[state=open]:animate-slide-in-left data-[state=closed]:animate-slide-out-left',
        top: 'inset-x-0 top-0 max-h-[85dvh] border-b border-border-subtle data-[state=open]:animate-slide-in-top data-[state=closed]:animate-slide-out-top',
        bottom: 'inset-x-0 bottom-0 max-h-[85dvh] rounded-t-overlay border-t border-border-subtle data-[state=open]:animate-slide-in-bottom data-[state=closed]:animate-slide-out-bottom',
      },
    },
    defaultVariants: { side: 'right' },
  },
)

export function SheetContent({
  className,
  side,
  children,
  ...props
}: ComponentProps<typeof SheetPrimitive.Content> & VariantProps<typeof sheetVariants>) {
  return (
    <SheetPrimitive.Portal>
      <DialogOverlay />
      <SheetPrimitive.Content className={cn(sheetVariants({ side }), className)} {...props}>
        {children}
        <SheetPrimitive.Close
          aria-label="Đóng"
          className="absolute right-4 top-4 rounded-sm p-1 text-fg-muted transition-colors hover:text-fg"
        >
          <X className="size-4" aria-hidden="true" />
        </SheetPrimitive.Close>
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  )
}

export function SheetHeader({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('flex flex-col gap-1.5', className)} {...props} />
}

export function SheetFooter({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('mt-auto flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)} {...props} />
}

export function SheetTitle({ className, ...props }: ComponentProps<typeof SheetPrimitive.Title>) {
  return <SheetPrimitive.Title className={cn('text-xl font-semibold', className)} {...props} />
}

export function SheetDescription({ className, ...props }: ComponentProps<typeof SheetPrimitive.Description>) {
  return <SheetPrimitive.Description className={cn('text-sm text-fg-muted', className)} {...props} />
}
