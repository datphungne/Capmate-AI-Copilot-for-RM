import { Badge, Button, Card, Skeleton } from '@/components/ui'
import { cn } from '@/lib/utils'
import { CashHistoryChart, CostBreakdown, historySummary } from './cash-history-chart'
import type { CashHistoryState } from './use-cash-history'

interface CashHistoryCardProps {
  audience: 'rm' | 'sme'
  state: CashHistoryState
  onRetry: () => void
  className?: string
}

/** What really happened: 12 months of statements. Always shown before the forecast. */
export function CashHistoryCard({ audience, state, onRetry, className }: CashHistoryCardProps) {
  return (
    <Card aria-labelledby="cash-history-h" className={cn('space-y-4 p-5 sm:p-6', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="cash-history-h" className="text-lg font-semibold tracking-tight">
          {audience === 'rm' ? 'Thực tế 12 tháng qua' : 'Tiền của bạn 12 tháng qua'}
        </h2>
        <Badge variant="tier-a">Từ sao kê ngân hàng</Badge>
      </div>
      <CashHistoryBody state={state} onRetry={onRetry} />
    </Card>
  )
}

export function CashHistoryBody({ state, onRetry, costs = true }: { state: CashHistoryState; onRetry: () => void; costs?: boolean }) {
  if (state.status === 'loading') return <Skeleton className="h-72 w-full" />
  if (state.status === 'empty') return <p className="text-sm text-fg-muted">Hồ sơ này chưa có sao kê 12 tháng.</p>
  if (state.status === 'error') {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
        <p>Chưa tải được sao kê.</p>
        <Button variant="outline" size="sm" onClick={onRetry}>Thử lại</Button>
      </div>
    )
  }
  return (
    <div className="space-y-5">
      <p className="text-[15px] leading-relaxed">{historySummary(state.history)}</p>
      <CashHistoryChart history={state.history} />
      {costs ? (
        <div className="space-y-3 border-t border-border-subtle pt-4">
          <h3 className="text-base font-semibold">Tiền đã chi vào đâu</h3>
          <CostBreakdown history={state.history} />
        </div>
      ) : null}
    </div>
  )
}
