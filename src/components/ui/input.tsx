import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export const fieldClasses =
  'w-full rounded-input border border-border-strong bg-surface-sunken px-3 text-sm text-fg placeholder:text-fg-subtle transition-[border-color,background-color,box-shadow] duration-150 ease-out hover:bg-surface-raised focus-visible:bg-surface-raised focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger'

export function Input({ className, type = 'text', ...props }: ComponentProps<'input'>) {
  return <input type={type} className={cn(fieldClasses, 'h-10', className)} {...props} />
}
