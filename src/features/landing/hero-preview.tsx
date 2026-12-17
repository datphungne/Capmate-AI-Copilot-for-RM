import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { CalendarClock, Lock, Timer } from 'lucide-react'
import { AdvisoryNotice, FactChip, StatusBadge } from '@/components/shared'
import { ErrorState, Skeleton, Switch, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui'
import { daysFromAsof, fmtDate } from '@/engine/dates'
import { vndShort } from '@/engine/text'
import { cn } from '@/lib/utils'
import { CashChart } from './cash-chart'
import { useDemoAnalyses, type DemoAnalysis } from './use-demo-analyses'

type PreviewTab = 'queue' | 'cash' | 'plans'

function PreviewSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Đang tải bản xem thử" className="space-y-2">
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full rounded-input" />
      ))}
    </div>
  )
}

function dueText(c: DemoAnalysis, urgent: boolean): { date: string; note: string } {
  const a = urgent ? c.urgent : c.base
  const d = a.forecast.criticalDate
  if (!d) return { date: 'Không có hạn trả', note: 'chưa có khoản đến hạn' }
  return { date: fmtDate(d), note: `còn ${daysFromAsof(d)} ngày` }
}

function QueueTab({ cases, selected, onSelect, urgent }: { cases: readonly DemoAnalysis[]; selected: string; onSelect: (id: string) => void; urgent: boolean }) {
  return (
    <ul className="space-y-2" aria-label="Hàng đợi 4 hồ sơ demo">
      {cases.map((c) => {
        const a = urgent ? c.urgent : c.base
        const due = dueText(c, urgent)
        const active = c.id === selected
        const pr = a.triage.priority
        return (
          <li key={c.id}>
            <button
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(c.id)}
              className={cn(
                'grid w-full grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded-input border px-3 py-2 text-left transition-colors duration-150 sm:grid-cols-[7rem_1fr_auto]',
                active ? 'border-accent bg-accent-soft' : 'border-border bg-elevated hover:border-border-strong',
              )}
            >
              <span className="flex items-center gap-2">
                <span className="font-mono text-sm font-semibold text-fg">{c.token}</span>
              </span>
              <span className="order-3 col-span-2 flex items-center gap-1.5 text-xs text-fg-muted sm:order-none sm:col-span-1">
                <CalendarClock className="size-3.5 shrink-0" aria-hidden />
                <span className="font-mono tabular-nums">{due.date}</span>
                <span className="text-fg-subtle">· {due.note}</span>
              </span>
              <span className="flex items-center justify-end gap-2">
                {pr ? <StatusBadge kind="priority" value={pr} compact /> : <span className="text-xs text-fg-subtle">Theo dõi</span>}
                <span className="w-[4.75rem] text-right font-mono text-xs tabular-nums text-fg">
                  <span className="sr-only">Cần </span>
                  {vndShort(a.forecast.nCeil)}
                </span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function Stat({ label, value, chip }: { label: string; value: string; chip: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-input border border-border bg-elevated px-2.5 py-2">
      <p className="truncate text-2xs text-fg-subtle">{label}</p>
      <p className="font-mono text-sm font-semibold tabular-nums text-fg">{value}</p>
      <div className="mt-1">{chip}</div>
    </div>
  )
}

function CashTab({ c, urgent }: { c: DemoAnalysis; urgent: boolean }) {
  const a = urgent ? c.urgent : c.base
  const f = a.forecast
  return (
    <div className="space-y-3">
      <div className="rounded-input border border-border bg-elevated p-2 pt-3">
        <CashChart forecast={f} label={c.token} />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Thấp nhất" value={vndShort(f.minB)} chip={<FactChip fact={a.facts.get(f.factIds.minB)} id={f.factIds.minB}>fact_id</FactChip>} />
        <Stat label="Cần bù N" value={vndShort(f.nCeil)} chip={<FactChip fact={a.facts.get(f.factIds.N)} id={f.factIds.N}>fact_id</FactChip>} />
        <Stat
          label="Còn tới hạn"
          value={f.slackDays === null ? 'Không có' : `${f.slackDays} ngày`}
          chip={<FactChip fact={a.facts.get(f.factIds.slack)} id={f.factIds.slack}>fact_id</FactChip>}
        />
      </div>
    </div>
  )
}

function PlansTab({ c, urgent }: { c: DemoAnalysis; urgent: boolean }) {
  const a = urgent ? c.urgent : c.base
  const baseRank = useMemo(() => new Map(c.base.ranking.map((r, i) => [r.productId, i + 1])), [c])
  const top = a.ranking.slice(0, 3)
  if (top.length === 0) {
    return (
      <div className="flex gap-3 rounded-card border border-border bg-elevated p-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-danger-soft text-danger">
          <Lock className="size-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-fg">Không có phương án vay nào được xếp hạng</p>
          <p className="mt-1 text-xs text-fg-muted">{a.decisionReason}</p>
          <div className="mt-2">
            <StatusBadge kind="decision" value={a.decision} />
          </div>
        </div>
      </div>
    )
  }
  return (
    <div>
      <ol className="space-y-2">
        {top.map((p, i) => {
          const score = p.score?.score ?? 0
          const before = baseRank.get(p.productId)
          const moved = urgent && before !== undefined && before !== i + 1
          return (
            <motion.li
              key={p.productId}
              layout="position"
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="rounded-input border border-border bg-elevated px-3 py-2"
            >
              <div className="flex items-center gap-2">
                <span className="grid size-5 shrink-0 place-items-center rounded-badge bg-accent-soft font-mono text-2xs font-semibold text-accent-soft-fg">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-fg" title={p.name}>
                  {p.name}
                </span>
                {moved ? (
                  <span className="shrink-0 rounded-badge bg-warning-soft px-1.5 py-0.5 font-mono text-2xs font-semibold text-warning">
                    #{before} → #{i + 1}
                  </span>
                ) : null}
                <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-fg">{score.toFixed(1)}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-sunken" aria-hidden>
                <div className="h-full origin-left rounded-full bg-accent" style={{ width: `${Math.max(4, Math.min(100, score))}%` }} />
              </div>
            </motion.li>
          )
        })}
      </ol>
      <p className="mt-2 text-xs text-fg-subtle">Điểm 0-100 theo chi phí, thời gian, khả năng trả nợ và bằng chứng. {a.regime.labelVi}.</p>
    </div>
  )
}

/** Live mini window: the real engine on the four demo SMEs, switchable between queue, cash flow and plans. */
export function HeroPreview({ className }: { className?: string }) {
  const { state, retry } = useDemoAnalyses()
  const [tab, setTab] = useState<PreviewTab>('queue')
  const [selected, setSelected] = useState<string>('SME0001')
  const [urgent, setUrgent] = useState(false)

  const current = state.status === 'ready' ? (state.cases.find((c) => c.id === selected) ?? state.cases[0]) : undefined

  return (
    <div className={cn('overflow-hidden rounded-card border border-border bg-panel shadow-lg', className)}>
      <div className="flex items-center justify-between gap-3 border-b border-border bg-sunken/60 px-3 py-2">
        <p className="truncate text-xs font-semibold text-fg-muted">
          CapMate · <span className="font-normal">Bản xem thử trực tiếp</span>
        </p>
        <p className="shrink-0 font-mono text-2xs text-fg-subtle">dữ liệu 03/12/2026</p>
      </div>
      <div className="p-3 sm:p-4">
        {state.status === 'error' ? (
          <ErrorState title="Không tải được bản xem thử" description={state.message} onRetry={retry} className="py-8" />
        ) : (
          <Tabs value={tab} onValueChange={(v) => setTab(v as PreviewTab)}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <TabsList aria-label="Màn hình xem thử">
                <TabsTrigger value="queue">Hàng đợi</TabsTrigger>
                <TabsTrigger value="cash">Dòng tiền</TabsTrigger>
                <TabsTrigger value="plans">Phương án</TabsTrigger>
              </TabsList>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-fg">
                <Timer className="size-3.5 text-fg-muted" aria-hidden />
                Lùi hạn 10 ngày
                <Switch checked={urgent} onCheckedChange={setUrgent} aria-label="Lùi hạn thanh toán 10 ngày" />
              </label>
            </div>
            <div className="mt-3 min-h-[17.5rem]">
              {state.status === 'loading' || !current ? (
                <PreviewSkeleton />
              ) : (
                <>
                  <TabsContent value="queue" className="mt-0">
                    <QueueTab cases={state.cases} selected={current.id} onSelect={setSelected} urgent={urgent} />
                  </TabsContent>
                  <TabsContent value="cash" className="mt-0">
                    <CaseSwitch cases={state.cases} selected={current.id} onSelect={setSelected} />
                    <CashTab c={current} urgent={urgent} />
                  </TabsContent>
                  <TabsContent value="plans" className="mt-0">
                    <CaseSwitch cases={state.cases} selected={current.id} onSelect={setSelected} />
                    <PlansTab c={current} urgent={urgent} />
                  </TabsContent>
                </>
              )}
            </div>
            <p aria-live="polite" className="sr-only">
              {current ? `Đang xem ${current.token}${urgent ? ', hạn thanh toán lùi 10 ngày' : ''}` : ''}
            </p>
          </Tabs>
        )}
        <AdvisoryNotice compact className="mt-3" />
      </div>
    </div>
  )
}

/** Compact case picker so the user can change case from the other tabs too. */
function CaseSwitch({ cases, selected, onSelect }: { cases: readonly DemoAnalysis[]; selected: string; onSelect: (id: string) => void }) {
  return (
    <div role="group" aria-label="Chọn hồ sơ" className="mb-2 flex flex-wrap gap-1.5">
      {cases.map((c) => (
        <button
          key={c.id}
          type="button"
          aria-pressed={c.id === selected}
          onClick={() => onSelect(c.id)}
          className={cn(
            'rounded-badge border px-2 py-1 font-mono text-2xs font-semibold transition-colors duration-150',
            c.id === selected ? 'border-accent bg-accent-soft text-accent-soft-fg' : 'border-border bg-elevated text-fg-muted hover:text-fg',
          )}
        >
          {c.token}
        </button>
      ))}
    </div>
  )
}
