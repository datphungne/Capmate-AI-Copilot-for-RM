import { businessName } from '@/data/business-names'
import type { ReactNode } from 'react'
import { FactChip, StatusBadge } from '@/components/shared'
import { CashTracker, CashTrackerLegend } from '@/components/viz/cash-tracker'
import { DeadlineRing } from '@/components/viz/deadline-ring'
import { SmeAvatar } from '@/components/viz/sme-avatar'
import { fmtDate, weekLabel } from '@/engine/dates'
import type { CaseAnalysis } from '@/engine/analyze'
import { formatVnd } from '@/lib/format'
import { cn } from '@/lib/utils'
import { CASE_STATE_LABELS, type CaseState } from '@/store/caseStore'

const pct = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 1 })

function Chip({ children, tone = 'plain' }: { children: ReactNode; tone?: 'plain' | 'alert' }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center rounded-full border px-2.5 text-xs font-medium',
        tone === 'alert' ? 'border-[#fca5a5]/40 bg-[#f87171]/15 text-[#fee2e2]' : 'border-white/15 bg-white/[0.07] text-white/85',
      )}
    >
      {children}
    </span>
  )
}

function Fact({ label, value, hint, factId, analysis, tone = 'plain' }: { label: string; value: string; hint?: string; factId?: string; analysis: CaseAnalysis; tone?: 'plain' | 'bad' | 'good' }) {
  const fact = factId ? analysis.facts.get(factId) : undefined
  return (
    <div className="hero-tile min-w-0 p-3.5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-white/75">{label}</p>
        {factId ? (
          <FactChip fact={fact} id={factId} className="border-white/15 bg-white/10 text-white/80 hover:text-white">
            ƒ
          </FactChip>
        ) : null}
      </div>
      <p className={cn('mt-1 break-words font-figure text-xl font-bold leading-tight tabular-nums sm:text-2xl', tone === 'bad' ? 'text-[#fecaca]' : tone === 'good' ? 'text-[#a7f3d0]' : 'text-white')}>{value}</p>
      {hint ? <p className="mt-1 line-clamp-2 text-xs text-white/65">{hint}</p> : null}
    </div>
  )
}

interface CaseHeroProps {
  analysis: CaseAnalysis
  state: CaseState
  consentActive: boolean
  /** true when the client switched sharing off (vs never switched it on) */
  consentRevoked: boolean
  simulated: boolean
}

/** Who this business is and how its cash looks, before any tab: the RM's one-screen briefing. */
export function CaseHero({ analysis, state, consentActive, consentRevoked, simulated }: CaseHeroProps) {
  const { sme, forecast: f, p08, triage } = analysis
  const spread = sme.gm - sme.oxr
  const ids = f.factIds
  return (
    <section aria-labelledby="case-title" className="hero-band rounded-2xl p-5 sm:p-7">
      <div className="flex flex-col gap-6 xl:flex-row xl:items-start xl:justify-between">
        <div className="flex min-w-0 gap-4">
          <SmeAvatar industry={sme.ic} hkd={sme.hkd === 1} size="lg" onDark />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              {triage.priority ? <StatusBadge kind="priority" value={triage.priority} route={triage.route} /> : null}
              {consentActive && triage.route !== 'NON_CREDIT_ONLY' ? <StatusBadge kind="decision" value={analysis.decision} /> : null}
              <Chip>{sme.sc === 'v' ? 'Sản phẩm VPBank' : 'So sánh nhiều ngân hàng'}</Chip>
              <Chip>{CASE_STATE_LABELS[state]}</Chip>
              {!consentActive ? <Chip tone="alert">{consentRevoked ? 'Khách đã tắt chia sẻ' : 'Chưa có đồng ý dữ liệu'}</Chip> : null}
              {simulated ? <Chip tone="alert">Đang xem kết quả mô phỏng</Chip> : null}
            </div>
            <h1 id="case-title" className="mt-3 flex flex-wrap items-baseline gap-x-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              <span>{businessName(sme.id)}</span>
              <span className="font-mono text-lg font-medium text-white/55">{sme.id}</span>
            </h1>
            <p className="mt-1.5 text-sm text-white/75">
              {sme.in} · {sme.lh} · {sme.yr} năm · CIC nhóm {sme.cic}
              {sme.odu ? ' · có nợ quá hạn' : ''}
            </p>
          </div>
        </div>
        {consentActive ? (
        <div className="flex items-center gap-4 xl:shrink-0">
          <DeadlineRing days={f.slackDays} onDark size={96} />
          <div className="text-sm">
            <p className="text-white/60">Hạn trả nhà cung cấp</p>
            <p className="font-figure text-lg font-semibold text-white tabular-nums">{f.criticalDate ? fmtDate(f.criticalDate) : 'Không có hạn cụ thể'}</p>
            <p className="text-xs text-white/60">{f.firstNegWeek ? `Bắt đầu thiếu tiền tuần ${f.firstNegWeek} (${weekLabel(f.firstNegWeek)})` : 'Đủ tiền trong 26 tuần'}</p>
          </div>
        </div>
        ) : null}
      </div>

      {consentActive ? (
        <>
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Fact analysis={analysis} label="Số vốn cần" value={formatVnd(f.N, { compact: true })} hint={`Thiếu thật ${formatVnd(f.F, { compact: true })} + mức an toàn ${formatVnd(f.S, { compact: true })}`} factId={ids.N} tone={f.N > 0 ? 'bad' : 'good'} />
        <Fact analysis={analysis} label={f.minB < 0 ? 'Lúc thiếu nhiều nhất' : 'Lúc tiền thấp nhất'} value={formatVnd(Math.abs(f.minB), { compact: true })} hint={`Tuần ${f.minWeek} · ${weekLabel(f.minWeek)}`} factId={ids.minB} tone={f.minB < 0 ? 'bad' : 'plain'} />
        <Fact analysis={analysis} label="Hạn mức chưa dùng" value={formatVnd(sme.limf * 1000, { compact: true })} hint={`Tại ${sme.bank}, lãi ${pct.format(sme.limr)}/năm`} />
        <Fact
          analysis={analysis}
          label="Lãi gộp so với chi phí"
          value={`${spread >= 0 ? 'Dư' : 'Hụt'} ${Math.abs(spread * 100).toFixed(1).replace('.', ',')} điểm`}
          hint={p08.triggered ? 'Chi phí cao hơn lãi, ưu tiên cải thiện lãi' : `Lãi gộp ${pct.format(sme.gm)} · chi phí ${pct.format(sme.oxr)}`}
          factId={p08.factId}
          tone={p08.triggered ? 'bad' : spread >= 0 ? 'good' : 'plain'}
        />
      </div>

      <div className="mt-6">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-white">Dòng tiền 26 tuần tới</p>
          <CashTrackerLegend className="[&_li]:text-white/70" />
        </div>
        <CashTracker balances={f.B} buffer={f.S} size="lg" interactive />
        <div className="mt-1.5 flex justify-between font-mono text-2xs text-white/50">
          <span>T1 · {weekLabel(1)}</span>
          <span className="hidden sm:inline">T13</span>
          <span>T26 · {weekLabel(26)}</span>
        </div>
      </div>
        </>
      ) : (
        <p className="mt-6 rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-white/75">Số liệu dòng tiền sẽ hiện ở đây khi khách đồng ý chia sẻ dữ liệu.</p>
      )}
    </section>
  )
}
