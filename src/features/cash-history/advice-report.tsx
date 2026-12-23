import { useMemo, type ReactNode } from 'react'
import { findProduct } from '@/data/catalogue'
import type { CaseAnalysis } from '@/engine'
import { loanTerm } from '@/engine/loanTerm'
import { clientReason, stripFactRefs } from '@/engine/clientAdvice'
import { ForecastChart } from '@/features/portal/forecast-chart'
import { formatDayMonth, plainMoney } from '@/features/portal/portal-data'
import { formatVnd } from '@/lib/format'
import { CashHistoryBody } from './cash-history-card'
import { ForecastReliability } from './forecast-reliability'
import { LATE_WEEKS, lateRisk, lateScenario } from './late-scenario'
import { useCashHistory } from './use-cash-history'

function Section({ step, title, children }: { step: number; title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-t border-border-subtle pt-5 first:border-t-0 first:pt-0">
      <h3 className="flex items-baseline gap-2.5 text-base font-semibold">
        <span aria-hidden className="tabular-nums text-accent">{step}</span>
        {title}
      </h3>
      {children}
    </section>
  )
}

function TermLine({ analysis, productId }: { analysis: CaseAnalysis; productId: string }) {
  const sizing = analysis.products.find((p) => p.productId === productId)?.sizing
  return sizing ? <p className="mt-2 text-[15px] leading-relaxed">{loanTerm(sizing, analysis.forecast).text}</p> : null
}

function Products({ analysis }: { analysis: CaseAnalysis }) {
  if (!analysis.headline) return null
  return (
    <ul className="space-y-3">
      {analysis.headline.components.map((c) => (
        <li key={c.productId} className="rounded-lg bg-surface-sunken p-4">
          <p className="text-base font-semibold">{findProduct(c.productId)?.name ?? c.productId}</p>
          <p className="text-sm text-fg-muted">{findProduct(c.productId)?.lender}</p>
          <dl className="mt-2 grid grid-cols-2 gap-3 text-base">
            <div>
              <dt className="text-sm text-fg-muted">Số tiền tham khảo</dt>
              <dd className="font-semibold tabular-nums">{formatVnd(c.q)}</dd>
            </div>
            <div>
              <dt className="text-sm text-fg-muted">Chi phí ước tính</dt>
              <dd className="font-semibold tabular-nums">{formatVnd(c.cost)}</dd>
            </div>
          </dl>
          <TermLine analysis={analysis} productId={c.productId} />
        </li>
      ))}
    </ul>
  )
}

/** Market cases: the client sees the VPBank option next to the first choice, on the same facts. */
function VpbankOption({ analysis }: { analysis: CaseAnalysis }) {
  const plan = analysis.headline ? analysis.vpbankAlt?.plan : null
  if (!plan?.sizing) return null
  const { q, cost, cover, disbursementDays } = plan.sizing
  return (
    <div className="rounded-lg border border-accent p-4" data-testid="client-vpbank-option">
      <p className="text-sm font-semibold text-accent">Lựa chọn tại VPBank</p>
      <p className="mt-1 text-base font-semibold">{plan.name}</p>
      <p className="mt-1 text-[15px] leading-relaxed">
        Vay được khoảng {plainMoney(q)}{cover < 1 ? ', chưa đủ số bạn cần' : ''}, chi phí khoảng {plainMoney(cost)}, tiền về sau {disbursementDays} ngày. Bạn hỏi chuyên viên để được tư vấn thêm.
      </p>
      <TermLine analysis={analysis} productId={plan.productId} />
    </div>
  )
}

interface AdviceReportProps {
  analysis: CaseAnalysis
  /** the message the RM wrote or edited; the RM signs the whole report */
  message: string | null
}

/**
 * The advice as one document, facts first: what happened, what may happen and how sure that is,
 * what the RM suggests, what to do next. The RM previews exactly what the client opens.
 */
export function AdviceReport({ analysis, message }: AdviceReportProps) {
  const { state, retry } = useCashHistory(analysis.caseId)
  const late = useMemo(() => lateScenario(analysis), [analysis])
  const f = analysis.forecast
  const lateNeed = useMemo(() => lateRisk(analysis, late), [analysis, late])
  const outlook =
    f.nCeil > 0
      ? `Theo dự báo, tiền xuống thấp nhất ở tuần ${f.minWeek}${f.minB < 0 ? `, thiếu khoảng ${plainMoney(-f.minB)}` : ''}. Nên chuẩn bị khoảng ${plainMoney(f.nCeil)}${f.criticalDate ? ` trước ngày ${formatDayMonth(f.criticalDate)}` : ''}.`
      : 'Theo dự báo, tiền đủ dùng trong 26 tuần tới.'
  return (
    <div className="space-y-6" data-testid="advice-report">
      <Section step={1} title="Tình hình thực tế 12 tháng qua">
        <CashHistoryBody state={state} onRetry={retry} costs={false} />
      </Section>
      <Section step={2} title="26 tuần tới, theo dự báo">
        <p className="text-[15px] leading-relaxed">{outlook}</p>
        <ForecastChart baseline={f.B} late={late.forecast.B} safeLevel={f.S} summary={outlook} />
        <ForecastReliability analysis={analysis} late={late} history={state.status === 'ready' ? state.history : null} />
      </Section>
      <Section step={3} title="Gợi ý cho bạn">
        <Products analysis={analysis} />
        <p className="text-[15px] leading-relaxed text-fg-muted">{clientReason(analysis)}</p>
        <VpbankOption analysis={analysis} />
        {lateNeed ? (
          <p className="rounded-lg border border-warning-line bg-warning-soft p-4 text-[15px] leading-relaxed" data-testid="late-risk">
            Nếu mọi khoản khách phải trả bạn đều về chậm {LATE_WEEKS} tuần, số vốn cần có thể tăng lên khoảng {plainMoney(late.forecast.nCeil)}. Bạn nên chốt ngày trả tiền với bên mua trước.
          </p>
        ) : null}
      </Section>
      {analysis.docs.missing.length > 0 ? (
        <Section step={4} title="Giấy tờ cần gửi thêm">
          <ul className="list-disc space-y-1 pl-5 text-[15px] leading-relaxed">
            {analysis.docs.missing.map((d) => <li key={d}>{d}</li>)}
          </ul>
        </Section>
      ) : null}
      {message ? (
        <Section step={analysis.docs.missing.length > 0 ? 5 : 4} title="Lời nhắn của chuyên viên">
          <p className="whitespace-pre-line rounded-lg bg-surface-sunken p-4 text-[15px] leading-relaxed">{stripFactRefs(message)}</p>
        </Section>
      ) : null}
    </div>
  )
}
