import { Popover } from 'radix-ui'
import type { ReactNode } from 'react'
import type { Fact } from '@/engine/types'
import { cn } from '@/lib/utils'

const TIER_CLASS: Record<Fact['source'], string> = {
  'Tier A': 'bg-tier-a-soft text-tier-a',
  'Tier B': 'bg-tier-b-soft text-tier-b',
  'Tier C': 'bg-tier-c-soft text-tier-c',
}

function formatFactValue(f: Fact): string {
  if (typeof f.value === 'string') return f.value
  switch (f.unit) {
    case 'VND':
      return `${new Intl.NumberFormat('vi-VN').format(f.value)} ₫`
    case '%':
      return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(f.value)}%`
    case 'ratio':
      return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(f.value * 100)}%`
    case 'days':
      return `${f.value} ngày`
    case 'week':
      return `Tuần ${f.value}`
    default:
      return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(f.value)
  }
}

interface FactChipProps {
  /** fact from the case Fact Store; when missing the chip renders the id as unverified */
  fact: Fact | undefined
  /** fallback id for display when the fact is not registered */
  id?: string
  children?: ReactNode
  className?: string
  /** show the raw fact id instead of the compact ƒ mark (audit-style screens) */
  showId?: boolean
}

/** Provenance chip bound to a fact_id Opens a popover with value, source tier and formula. */
export function FactChip({ fact, id, children, className, showId = false }: FactChipProps) {
  const fid = fact?.id ?? id ?? 'fact'
  const isMark = !showId && (children === undefined || children === 'ƒ')
  return (
    <Popover.Root>
      <Popover.Trigger
        className={cn(
          'inline-flex items-center gap-1 align-middle text-2xs text-fg-muted transition-colors hover:text-fg',
          isMark
            ? 'size-5 justify-center rounded-full font-serif text-xs italic hover:bg-accent-soft hover:text-accent-soft-fg'
            : 'rounded-badge border border-border-subtle bg-surface-sunken px-1.5 py-0.5 font-mono hover:border-border-strong',
          className,
        )}
        aria-label={`Nguồn số liệu ${fid}`}
      >
        {children ?? (showId ? fid : 'ƒ')}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={6}
          className="z-50 w-72 rounded-card border border-border-subtle bg-surface-raised p-3 text-sm text-fg shadow-lg data-[state=open]:animate-zoom-in"
        >
          {fact ? (
            <dl className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <dt className="font-mono text-2xs text-fg-muted">{fact.id}</dt>
                <dd className={cn('rounded-badge px-1.5 py-0.5 text-2xs font-semibold', TIER_CLASS[fact.source])}>{fact.source}</dd>
              </div>
              <dt className="sr-only">Nội dung</dt>
              <dd className="font-medium">{fact.label}</dd>
              <dt className="sr-only">Giá trị</dt>
              <dd className="font-figure text-base tabular-nums">{formatFactValue(fact)}</dd>
              {fact.formula ? (
                <>
                  <dt className="pt-1 text-2xs uppercase tracking-wide text-fg-muted">Công thức</dt>
                  <dd className="font-mono text-xs text-fg-muted">{fact.formula}</dd>
                </>
              ) : null}
            </dl>
          ) : (
            <p className="text-fg-muted">
              <span className="font-mono">{fid}</span> chưa có trong Fact Store của hồ sơ này. Số liệu không được dùng trong bản nháp.
            </p>
          )}
          <Popover.Arrow className="fill-border" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
