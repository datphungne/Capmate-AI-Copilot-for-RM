import { useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import { Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { cn } from '@/lib/utils'

export interface DataToolbarProps {
  /** committed (debounced) search text owned by the parent */
  searchValue: string
  /** called 250ms after the user stops typing, and immediately when cleared */
  onSearchChange: (value: string) => void
  searchPlaceholder?: string
  searchLabel?: string
  /** filter chips / selects */
  filters?: ReactNode
  activeFilterCount?: number
  onClearFilters?: () => void
  /** right-aligned actions (add, export, ...) */
  actions?: ReactNode
  /** e.g. "24 / 1.350 hồ sơ" */
  resultSummary?: ReactNode
  className?: string
}

export function DataToolbar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Tìm kiếm',
  searchLabel = 'Tìm kiếm',
  filters,
  activeFilterCount = 0,
  onClearFilters,
  actions,
  resultSummary,
  className,
}: DataToolbarProps) {
  const [text, setText] = useState(searchValue)
  const [prevExternal, setPrevExternal] = useState(searchValue)
  const debounced = useDebouncedValue(text, 250)

  // A change made by the parent (preset, reset) replaces the typed text; our own commits do not.
  if (prevExternal !== searchValue) {
    setPrevExternal(searchValue)
    if (searchValue !== debounced) setText(searchValue)
  }

  const commit = useEffectEvent((v: string) => {
    if (v !== searchValue) onSearchChange(v)
  })
  useEffect(() => {
    commit(debounced)
  }, [debounced])

  const hasFilters = activeFilterCount > 0 || text.length > 0

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[14rem] flex-1 sm:max-w-sm">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" />
          <Input
            type="search"
            role="searchbox"
            aria-label={searchLabel}
            placeholder={searchPlaceholder}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden"
          />
          {text ? (
            <button
              type="button"
              aria-label="Xoá nội dung tìm kiếm"
              onClick={() => {
                setText('')
                onSearchChange('')
              }}
              className="absolute right-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-badge text-fg-muted transition-colors hover:text-fg"
            >
              <X aria-hidden className="size-4" />
            </button>
          ) : null}
        </div>
        {actions ? <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {filters}
        {activeFilterCount > 0 ? (
          <span className="rounded-badge bg-accent-soft px-2 py-1 font-figure text-xs font-semibold text-accent-soft-fg tabular-nums" aria-live="polite">
            {activeFilterCount} bộ lọc
          </span>
        ) : null}
        {hasFilters && onClearFilters ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setText('')
              onClearFilters()
            }}
          >
            <X aria-hidden /> Xoá lọc
          </Button>
        ) : null}
        {resultSummary ? <p className="ml-auto text-xs text-fg-muted tabular-nums" aria-live="polite">{resultSummary}</p> : null}
      </div>
    </div>
  )
}
