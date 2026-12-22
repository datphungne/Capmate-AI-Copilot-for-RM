import { Check } from 'lucide-react'
import { CashTracker, CashTrackerLegend } from '@/components/viz/cash-tracker'
import { DeadlineRing } from '@/components/viz/deadline-ring'
import type { CaseAnalysis } from '@/engine'
import { ASOF } from '@/engine/dates'
import { cn } from '@/lib/utils'
import { LIFECYCLE_ORDER } from '@/store/caseStore'
import type { CaseState } from '@/store/caseStore'
import { formatDayMonth, plainMoney } from './portal-data'

interface JourneyStep {
  label: string
  done: boolean
}

/** The customer's four steps, read from consent and the case state the RM moves. */
export function journeySteps(consentOk: boolean, state: CaseState): readonly JourneyStep[] {
  const at = LIFECYCLE_ORDER.indexOf(state)
  const past = (s: CaseState) => at >= LIFECYCLE_ORDER.indexOf(s)
  return [
    { label: 'Bật chia sẻ dữ liệu', done: consentOk },
    { label: 'Gửi giấy tờ', done: consentOk && past('EVALUATING') },
    { label: 'Chuyên viên chuẩn bị tư vấn', done: consentOk && past('APPROVED') },
    { label: 'Nhận lời khuyên', done: consentOk && state === 'RELEASED' },
  ]
}

function Journey({ steps }: { steps: readonly JourneyStep[] }) {
  const current = steps.findIndex((s) => !s.done)
  return (
    <ol aria-label="Tiến trình hồ sơ của bạn" className="grid grid-cols-4 gap-2">
      {steps.map((s, i) => {
        const isCurrent = i === current
        return (
          <li key={s.label} aria-current={isCurrent ? 'step' : undefined} className="min-w-0">
            <div className={cn('h-1.5 rounded-full', s.done ? 'bg-[#34d399]' : isCurrent ? 'bg-white/60' : 'bg-white/15')} />
            <p className={cn('mt-2 flex items-center gap-1 text-xs leading-tight sm:text-sm', s.done ? 'text-[#a7f3d0]' : isCurrent ? 'font-semibold text-white' : 'text-white/55')}>
              {s.done ? <Check className="size-3.5 shrink-0" aria-hidden="true" /> : null}
              <span>{s.label}</span>
              <span className="sr-only">{s.done ? ' (đã xong)' : isCurrent ? ' (bước hiện tại)' : ''}</span>
            </p>
          </li>
        )
      })}
    </ol>
  )
}

interface PortalHeroProps {
  analysis: CaseAnalysis
  consentOk: boolean
  state: CaseState
  headline: string
  token: string
}

/**
 * The customer's first screen: one sentence, a countdown, the 26-week strip and where the file stands.
 * Until the RM releases advice the figures are labelled as a preliminary estimate (BRD US-08: no advice before review).
 */
export function PortalHero({ analysis, consentOk, state, headline, token }: PortalHeroProps) {
  const f = analysis.forecast
  const released = state === 'RELEASED'
  return (
    <section aria-labelledby="portal-hero-title" className="hero-band rounded-2xl p-5 sm:p-7">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-white">{token}</span>
        <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', released ? 'bg-[#34d399]/20 text-[#d1fae5]' : 'bg-[#fcd34d]/15 text-[#fef3c7]')}>
          {released ? 'Chuyên viên đã gửi tư vấn' : 'Ước tính ban đầu · chuyên viên sẽ xác nhận'}
        </span>
      </div>

      <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <h2 id="portal-hero-title" className="max-w-xl text-xl font-bold leading-snug tracking-tight text-white sm:text-[1.75rem] sm:leading-snug">
          {headline}
        </h2>
        {consentOk && f.criticalDate ? (
          <div className="flex shrink-0 items-center gap-3">
            <DeadlineRing days={f.slackDays} onDark size={84} />
            <div className="text-sm">
              <p className="text-white/60">Hạn trả</p>
              <p className="font-figure text-lg font-semibold tabular-nums text-white">{formatDayMonth(f.criticalDate)}</p>
              {f.nCeil > 0 ? <p className="text-xs text-white/60">Cần khoảng {plainMoney(f.nCeil)}</p> : null}
            </div>
          </div>
        ) : null}
      </div>

      {consentOk ? (
        <div className="mt-6">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-white">Mỗi ô là một tuần, tính từ {formatDayMonth(ASOF)}</p>
            <CashTrackerLegend className="[&_li]:text-white/70" />
          </div>
          <CashTracker balances={f.B} buffer={f.S} size="md" />
        </div>
      ) : null}

      <div className="mt-6 border-t border-white/10 pt-5">
        <Journey steps={journeySteps(consentOk, state)} />
      </div>
    </section>
  )
}
