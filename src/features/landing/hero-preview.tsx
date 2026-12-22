import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { Info, Lock, Timer } from 'lucide-react'
import { FactChip, StatusBadge } from '@/components/shared'
import { Badge, ErrorState, Skeleton, Switch, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui'
import { daysFromAsof, fmtDate } from '@/engine/dates'
import { vndShort } from '@/engine/text'
import { ADVISORY_NOTICE_TEXT } from '@/engine/wording'
import { cn } from '@/lib/utils'
import { CashChart, ChartLegend } from './cash-chart'
import { useDemoAnalyses, type DemoAnalysis } from './use-demo-analyses'

type PreviewTab = 'queue' | 'cash' | 'plans'

const PRIORITY_PLAIN = {
  P1: { label: 'Gấp', variant: 'p1' },
  P2: { label: 'Cần sớm', variant: 'p2' },
  P3: { label: 'Thấp', variant: 'p3' },
} as const

function PreviewSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Đang tải bản xem thử" className="space-y-2">
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} className="h-16 w-full rounded-input" />
      ))}
    </div>
  )
}

function dueText(c: DemoAnalysis, urgent: boolean): { date: string; note: string } {
  const a = urgent ? c.urgent : c.base
  const d = a.forecast.criticalDate
  if (!d) return { date: '', note: '' }
  return { date: fmtDate(d), note: `còn ${daysFromAsof(d)} ngày` }
}

function QueueTab({ cases, selected, onSelect, urgent }: { cases: readonly DemoAnalysis[]; selected: string; onSelect: (id: string) => void; urgent: boolean }) {
  return (
    <ul className="space-y-2" aria-label="Doanh nghiệp cần chú ý hôm nay">
      {cases.map((c) => {
        const a = urgent ? c.urgent : c.base
        const due = dueText(c, urgent)
        const active = c.id === selected
        const pr = a.triage.priority ? PRIORITY_PLAIN[a.triage.priority] : null
        return (
          <li key={c.id}>
            <button
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(c.id)}
              className={cn(
                'flex min-h-14 w-full items-center justify-between gap-3 rounded-input border px-3 py-2.5 text-left transition-colors duration-150',
                active ? 'border-accent bg-accent-soft' : 'border-border-subtle bg-surface-raised hover:border-border-strong',
              )}
            >
              <span className="min-w-0">
                <span className="flex items-center gap-2">
                  <span className="font-mono text-sm font-semibold text-fg">{c.token}</span>
                  {pr ? <Badge variant={pr.variant}>{pr.label}</Badge> : <span className="text-xs text-fg-subtle">Chưa gấp</span>}
                </span>
                <span className="mt-1 block text-xs text-fg-muted">
                  {due.date ? (
                    <>
                      Hạn trả <span className="font-figure tabular-nums">{due.date}</span> · {due.note}
                    </>
                  ) : (
                    'Chưa có khoản đến hạn trả'
                  )}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-figure text-sm font-semibold tabular-nums text-fg">{vndShort(a.forecast.nCeil)}</span>
                <span className="block text-xs text-fg-subtle">cần chuẩn bị</span>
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
    <div className="min-w-0 rounded-input border border-border-subtle bg-surface-raised px-3 py-2.5">
      <p className="text-xs leading-snug text-fg-muted">{label}</p>
      <p className="mt-0.5 font-figure text-sm font-semibold tabular-nums text-fg">{value}</p>
      <div className="mt-1">{chip}</div>
    </div>
  )
}

function CashTab({ c, urgent }: { c: DemoAnalysis; urgent: boolean }) {
  const a = urgent ? c.urgent : c.base
  const f = a.forecast
  return (
    <div className="space-y-3">
      <div className="rounded-input border border-border-subtle bg-surface-raised p-3">
        <p className="mb-2 text-sm font-medium text-fg">Số dư tài khoản dự kiến trong 26 tuần tới</p>
        <CashChart forecast={f} label={c.token} />
        <ChartLegend className="mt-2" />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Số dư thấp nhất" value={vndShort(f.minB)} chip={<FactChip fact={a.facts.get(f.factIds.minB)} id={f.factIds.minB}>Nguồn</FactChip>} />
        <Stat label="Số tiền cần chuẩn bị" value={vndShort(f.nCeil)} chip={<FactChip fact={a.facts.get(f.factIds.N)} id={f.factIds.N}>Nguồn</FactChip>} />
        <Stat
          label="Còn lại"
          value={f.slackDays === null ? 'Chưa có' : `${f.slackDays} ngày`}
          chip={<FactChip fact={a.facts.get(f.factIds.slack)} id={f.factIds.slack}>Nguồn</FactChip>}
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
      <div className="flex gap-3 rounded-input border border-border-subtle bg-surface-raised p-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-danger-soft text-danger">
          <Lock className="size-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-fg">Không nên vay thêm lúc này</p>
          <p className="mt-1 text-sm text-fg-muted">{a.decisionReason}</p>
          <div className="mt-2">
            <StatusBadge kind="decision" value={a.decision} />
          </div>
        </div>
      </div>
    )
  }
  return (
    <div>
      <p className="mb-2 text-sm font-medium text-fg">Ba cách bù khoảng thiếu, xếp từ phù hợp nhất</p>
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
              className="rounded-input border border-border-subtle bg-surface-raised px-3 py-2.5"
            >
              <div className="flex items-center gap-2">
                <span className="grid size-6 shrink-0 place-items-center rounded-badge bg-surface-sunken font-mono text-xs font-semibold text-fg">{i + 1}</span>
                <span className="min-w-0 flex-1 text-sm font-medium leading-snug text-fg">{p.name}</span>
                {moved ? (
                  <span className="shrink-0 rounded-badge bg-warning-soft px-1.5 py-0.5 text-xs font-semibold text-warning">
                    Từ hạng {before}
                  </span>
                ) : null}
                <span className="shrink-0 font-figure text-sm font-semibold tabular-nums text-fg">{score.toFixed(0)}</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-sunken" aria-hidden>
                <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(4, Math.min(100, score))}%` }} />
              </div>
            </motion.li>
          )
        })}
      </ol>
      <p className="mt-2 text-xs text-fg-muted" title={a.regime.labelVi}>
        Điểm phù hợp tối đa 100, xét chi phí, thời gian, khả năng trả và độ tin cậy của số liệu.
      </p>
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
    <div className={cn('overflow-hidden rounded-card border border-border-subtle bg-surface-raised shadow-sm', className)}>
      <div className="flex items-center justify-between gap-3 border-b border-border-subtle px-4 py-3">
        <p className="text-sm font-semibold text-fg">Xem thử ngay</p>
        <p className="text-xs text-fg-subtle">Dữ liệu mô phỏng 03/12/2026</p>
      </div>
      <div className="p-3 sm:p-4">
        {state.status === 'error' ? (
          <ErrorState title="Không tải được bản xem thử" description={state.message} onRetry={retry} className="py-8" />
        ) : (
          <Tabs value={tab} onValueChange={(v) => setTab(v as PreviewTab)}>
            <TabsList aria-label="Màn hình xem thử" className="flex w-full">
              <TabsTrigger value="queue" className="h-11 flex-1">Danh sách ưu tiên</TabsTrigger>
              <TabsTrigger value="cash" className="h-11 flex-1">Dòng tiền</TabsTrigger>
              <TabsTrigger value="plans" className="h-11 flex-1">Phương án</TabsTrigger>
            </TabsList>
            <label className="mt-3 flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-input border border-border-subtle px-3 py-1.5 text-sm font-medium text-fg">
              <span className="flex items-center gap-2">
                <Timer className="size-4 shrink-0 text-fg-muted" aria-hidden />
                <span>
                  Thử tình huống: lùi hạn trả 10 ngày
                </span>
              </span>
              <Switch checked={urgent} onCheckedChange={setUrgent} aria-label="Thử tình huống lùi hạn trả 10 ngày" />
            </label>
            <div className="mt-3">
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
              {current ? `Đang xem ${current.token}${urgent ? ', hạn trả lùi 10 ngày' : ''}` : ''}
            </p>
          </Tabs>
        )}
        <p role="note" className="mt-3 flex items-start gap-1.5 text-xs text-fg-subtle">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {ADVISORY_NOTICE_TEXT}
        </p>
      </div>
    </div>
  )
}

/** Case picker so the user can change case from the other tabs too. */
function CaseSwitch({ cases, selected, onSelect }: { cases: readonly DemoAnalysis[]; selected: string; onSelect: (id: string) => void }) {
  return (
    <div role="group" aria-label="Chọn doanh nghiệp" className="mb-3 grid grid-cols-4 gap-1.5">
      {cases.map((c) => (
        <button
          key={c.id}
          type="button"
          aria-pressed={c.id === selected}
          onClick={() => onSelect(c.id)}
          className={cn(
            'h-11 rounded-input border px-1 font-mono text-xs font-semibold transition-colors duration-150',
            c.id === selected ? 'border-accent bg-accent-soft text-accent-soft-fg' : 'border-border-subtle bg-surface-raised text-fg-muted hover:text-fg',
          )}
        >
          {c.token}
        </button>
      ))}
    </div>
  )
}
