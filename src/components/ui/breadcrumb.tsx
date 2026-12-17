import type { ComponentProps } from 'react'
import { Slot } from 'radix-ui'
import { ChevronRight, Ellipsis } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Breadcrumb(props: ComponentProps<'nav'>) {
  return <nav aria-label="Đường dẫn" {...props} />
}

export function BreadcrumbList({ className, ...props }: ComponentProps<'ol'>) {
  return <ol className={cn('flex flex-wrap items-center gap-1.5 text-sm text-fg-muted sm:gap-2', className)} {...props} />
}

export function BreadcrumbItem({ className, ...props }: ComponentProps<'li'>) {
  return <li className={cn('inline-flex items-center gap-1.5', className)} {...props} />
}

/** Use `asChild` to wrap a react-router `<Link>`. */
export function BreadcrumbLink({ asChild, className, ...props }: ComponentProps<'a'> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'a'
  return <Comp className={cn('rounded-badge transition-colors hover:text-fg', className)} {...props} />
}

export function BreadcrumbPage({ className, ...props }: ComponentProps<'span'>) {
  return <span aria-current="page" className={cn('font-semibold text-fg', className)} {...props} />
}

export function BreadcrumbSeparator({ children, className, ...props }: ComponentProps<'li'>) {
  return (
    <li role="presentation" aria-hidden="true" className={cn('[&>svg]:size-3.5', className)} {...props}>
      {children ?? <ChevronRight />}
    </li>
  )
}

export function BreadcrumbEllipsis({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span role="presentation" aria-hidden="true" className={cn('flex size-6 items-center justify-center', className)} {...props}>
      <Ellipsis className="size-4" />
      <span className="sr-only">Xem thêm</span>
    </span>
  )
}
