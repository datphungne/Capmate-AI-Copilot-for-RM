import { CalendarClock, HandCoins, PiggyBank, Settings2, UserRoundPlus, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { CaseAnalysis } from '@/engine'
import { cn } from '@/lib/utils'
import { KIND_LABEL, mateSuggestions } from './mate-suggestions'
import type { SuggestionKind } from './mate-suggestions'

const KIND_ICON: Readonly<Record<SuggestionKind, LucideIcon>> = {
  grow: PiggyBank,
  protect: ShieldCheck,
  collect: HandCoins,
  operate: Settings2,
  improve: TrendingUp,
  supplier: CalendarClock,
  owner: UserRoundPlus,
}

const KIND_TONE: Readonly<Record<SuggestionKind, string>> = {
  grow: 'bg-accent-soft text-accent-soft-fg',
  protect: 'bg-info-soft text-info',
  collect: 'bg-warning-soft text-warning',
  operate: 'bg-secondary-soft text-secondary-soft-fg',
  improve: 'bg-success-soft text-success',
  supplier: 'bg-info-soft text-info',
  owner: 'bg-accent-soft text-accent-soft-fg',
}

/** Talking points for the RM's next call, shown for every client, including those who need no loan. */
export function MateSuggestionsCard({ analysis, className }: { analysis: CaseAnalysis; className?: string }) {
  const items = mateSuggestions(analysis)
  if (items.length === 0) return null
  return (
    <section aria-labelledby="mate-tips" className={cn('rounded-xl border border-border-subtle bg-surface-raised p-5 shadow-sm', className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="mate-tips" className="flex items-center gap-2 text-base font-semibold">
          <Sparkles aria-hidden className="size-4 text-accent" />
          Gợi ý từ CapMate cho cuộc gọi tới
        </h2>
        <p className="text-xs text-fg-muted">{analysis.p08.triggered ? 'Lúc này chưa nên vay, đây là những gì bạn vẫn có thể giúp' : analysis.forecast.N <= 0 ? 'Khách chưa cần vay, đây là những gì bạn vẫn có thể giúp' : 'Ngoài khoản vay, bạn có thể trao đổi thêm'}</p>
      </div>
      <ul className="mt-4 grid gap-3 md:grid-cols-2">
        {items.map((s) => {
          const Icon = KIND_ICON[s.kind]
          return (
            <li key={s.id} className="flex gap-3 rounded-lg border border-border-subtle p-4 transition-colors hover:border-border-strong">
              <span aria-hidden className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', KIND_TONE[s.kind])}>
                <Icon className="size-4" />
              </span>
              <div className="min-w-0 space-y-1">
                <p className="text-2xs font-semibold uppercase tracking-wide text-fg-muted">{KIND_LABEL[s.kind]}</p>
                <p className="text-sm font-semibold">{s.title}</p>
                <p className="text-sm text-fg-muted">{s.why}</p>
                <p className="text-sm">{s.offer}</p>
              </div>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-xs text-fg-muted">Gợi ý để trao đổi, chưa phải chào bán. Mức phí và lãi suất theo biểu phí hiện hành của VPBank.</p>
    </section>
  )
}
