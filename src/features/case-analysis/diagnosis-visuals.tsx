import type { ReactNode } from 'react'
import { FactChip } from '@/components/shared'
import type { CaseAnalysis } from '@/engine'
import type { Fact } from '@/engine/types'
import { formatVnd } from '@/lib/format'
import { cn } from '@/lib/utils'

const money = (n: number) => formatVnd(n, { compact: true })
const pctText = (r: number) => `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(r * 100)}%`

interface BarProps {
  label: ReactNode
  value: string
  /** 0..1 share of the shared scale */
  segments: readonly { share: number; className: string; title: string }[]
  fact?: Fact | undefined
  note?: ReactNode
}

/** One labelled horizontal bar on a scale shared with its siblings, so lengths compare honestly. */
function Bar({ label, value, segments, fact, note }: BarProps) {
  return (
    <div className="grid grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)] items-center gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_7.5rem]">
      <p className="text-sm text-fg-muted">{label}</p>
      <div className="flex h-7 overflow-hidden rounded-md bg-surface-sunken" aria-hidden>
        {segments.map((s) => (
          <div key={s.title} title={s.title} className={cn('h-full first:rounded-l-md last:rounded-r-md [&:not(:first-child)]:border-l-2 [&:not(:first-child)]:border-surface-raised', s.className)} style={{ width: `${Math.max(0, Math.min(1, s.share)) * 100}%` }} />
        ))}
      </div>
      <p className="col-start-2 flex items-center gap-1.5 font-figure text-sm font-semibold tabular-nums sm:col-start-auto sm:justify-end">
        {value}
        {fact ? <FactChip fact={fact} /> : null}
      </p>
      {note ? <p className="col-start-2 text-xs text-fg-muted sm:col-span-2">{note}</p> : null}
    </div>
  )
}

/** "How much is needed, and where can it come from": need split into real gap + safety cushion, next to the unused limit. */
export function NeedBridge({ analysis }: { analysis: CaseAnalysis }) {
  const f = analysis.forecast
  const sme = analysis.sme
  const limit = sme.limf * 1000
  const cushion = Math.max(0, f.N - f.F)
  const scale = Math.max(f.N, limit, 1)
  const covered = f.N > 0 ? Math.min(1, limit / f.N) : 1
  const facts = analysis.facts
  if (f.N <= 0) {
    return <p className="rounded-lg bg-success-soft p-4 text-sm text-success">Tiền luôn trên mức an toàn trong 26 tuần, chưa cần thu xếp thêm vốn.</p>
  }
  return (
    <div className="space-y-4">
      <Bar
        label="Cần thu xếp"
        value={money(f.N)}
        fact={facts.get(f.factIds.N)}
        segments={[
          { share: f.F / scale, className: 'bg-danger', title: 'Thiếu tiền thật' },
          { share: cushion / scale, className: 'bg-warning/70', title: 'Dự phòng an toàn' },
        ]}
        note={
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            <Key className="bg-danger">Thiếu thật {money(f.F)}</Key>
            <Key className="bg-warning/70">Dự phòng {analysis.deltas.bufferDays} ngày chi phí · {money(cushion)}</Key>
          </span>
        }
      />
      <Bar
        label={`Hạn mức chưa dùng · ${sme.bank}`}
        value={money(limit)}
        segments={[{ share: limit / scale, className: 'bg-accent/80', title: 'Hạn mức chưa dùng' }]}
      />
      <div className="flex items-center gap-3 rounded-lg border border-border-subtle p-3">
        <div className="relative size-11 shrink-0" aria-hidden>
          <svg viewBox="0 0 36 36" className="size-11 -rotate-90">
            <circle cx="18" cy="18" r="15" fill="none" stroke="var(--bg-sunken)" strokeWidth="5" />
            <circle cx="18" cy="18" r="15" fill="none" stroke="var(--accent)" strokeWidth="5" strokeLinecap="round" strokeDasharray={`${covered * 94.25} 94.25`} />
          </svg>
        </div>
        <p className="text-sm">
          <strong className="font-semibold tabular-nums">{pctText(covered)}</strong> nhu cầu có thể lấy từ hạn mức sẵn có
          {covered < 1 ? <>, còn thiếu <strong className="font-semibold tabular-nums">{money(f.N - limit)}</strong> cần phương án khác.</> : ', không cần mở khoản vay mới.'}
        </p>
      </div>
    </div>
  )
}

function Key({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className={cn('size-2.5 rounded-[3px]', className)} />
      {children}
    </span>
  )
}

/** Which weeks run short, as two 13-week rows of dots: crowded near-term = timing; spread to the end = structural. */
export function ShortWeeks({ analysis }: { analysis: CaseAnalysis }) {
  const B = analysis.forecast.B
  const rows = [
    { label: 'Quý tới', from: 1 },
    { label: 'Quý sau', from: 14 },
  ]
  return (
    <div className="space-y-2">
      {rows.map((r) => {
        const weeks = Array.from({ length: 13 }, (_, i) => r.from + i)
        const short = weeks.filter((w) => (B[w] ?? 0) < 0).length
        return (
          <div key={r.label} className="grid grid-cols-[4.5rem_minmax(0,1fr)_3.5rem] items-center gap-3">
            <p className="text-xs text-fg-muted">{r.label}</p>
            <div className="grid grid-cols-13 gap-[3px]" aria-hidden>
              {weeks.map((w) => (
                <span key={w} title={`Tuần ${w}`} className={cn('aspect-square rounded-[3px]', (B[w] ?? 0) < 0 ? 'bg-danger' : 'bg-border-subtle')} />
              ))}
            </div>
            <p className="text-right text-xs font-semibold tabular-nums">{short}/13</p>
          </div>
        )
      })}
      <p className="sr-only">{`Số tuần thiếu tiền: quý tới ${analysis.forecast.negWeeksNear}, quý sau ${analysis.forecast.negWeeksMedium}.`}</p>
    </div>
  )
}

/** Gross margin against operating cost on one scale: the gap between the two bars is the whole story. */
export function MarginBars({ analysis, fact }: { analysis: CaseAnalysis; fact?: Fact | undefined }) {
  const { gm, oxr } = analysis.sme
  const scale = Math.max(gm, oxr, 0.01) * 1.1
  const gap = gm - oxr
  return (
    <div className="space-y-3">
      <Bar label="Lãi gộp / doanh thu" value={pctText(gm)} segments={[{ share: gm / scale, className: 'bg-accent/80', title: 'Lãi gộp' }]} />
      <Bar label="Chi phí vận hành / doanh thu" value={pctText(oxr)} segments={[{ share: oxr / scale, className: gap < 0 ? 'bg-danger' : 'bg-fg-subtle/50', title: 'Chi phí vận hành' }]} />
      <p className={cn('flex items-center gap-1.5 text-sm font-medium', gap < -0.005 ? 'text-danger' : 'text-success')}>
        {gap >= 0 ? `Lãi gộp cao hơn chi phí ${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(gap * 100)} điểm` : `Chi phí vượt lãi gộp ${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(-gap * 100)} điểm`}
        {fact ? <FactChip fact={fact} /> : null}
      </p>
    </div>
  )
}

/** Need against one month of operating cost, the second leg of the P08 lock. */
export function NeedVsOpex({ need, opexMonthly, needFact }: { need: number; opexMonthly: number; needFact?: Fact | undefined }) {
  const scale = Math.max(need, opexMonthly, 1)
  return (
    <div className="space-y-3">
      <Bar label="Cần thu xếp" value={money(need)} fact={needFact} segments={[{ share: need / scale, className: need > opexMonthly ? 'bg-danger' : 'bg-warning/70', title: 'Cần thu xếp' }]} />
      <Bar label="Chi phí 1 tháng" value={money(opexMonthly)} segments={[{ share: opexMonthly / scale, className: 'bg-fg-subtle/50', title: 'Chi phí vận hành một tháng' }]} />
    </div>
  )
}
