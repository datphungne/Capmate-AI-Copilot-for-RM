import type { CaseAnalysis } from '@/engine'
import { RECENT_MONTHS, checkForecast, type CashHistory, type RealityCheck } from '@/engine/cashHistory'
import { plainMoney } from '@/features/portal/portal-data'
import { LATE_WEEKS } from './late-scenario'

const VERDICT: Readonly<Record<RealityCheck['verdict'], string>> = {
  higher: 'Dự báo đang trông vào mức thu cao hơn thực tế gần đây, nên cần xem kỹ các khoản sắp thu.',
  similar: 'Dự báo sát với mức thu thực tế gần đây.',
  lower: 'Dự báo đang thận trọng hơn mức thu thực tế gần đây.',
}

interface ForecastReliabilityProps {
  analysis: CaseAnalysis
  late: CaseAnalysis
  history: CashHistory | null
}

const need = (a: CaseAnalysis): string => (a.forecast.nCeil > 0 ? plainMoney(a.forecast.nCeil) : 'chưa cần')

/** A forecast is not a promise: compare it with real collections and with customers paying late. */
export function ForecastReliability({ analysis, late, history }: ForecastReliabilityProps) {
  const check = history ? checkForecast(history, analysis.sme) : null
  return (
    <div className="space-y-3 rounded-lg bg-surface-sunken p-4" data-testid="forecast-reliability">
      <h3 className="text-base font-semibold">Dự báo này chắc đến đâu?</h3>
      <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-fg-muted">Số vốn cần, đúng như dự báo</dt>
          <dd className="text-lg font-semibold tabular-nums">{need(analysis)}</dd>
        </div>
        <div>
          <dt className="text-fg-muted">Nếu khách nợ trả chậm {LATE_WEEKS} tuần</dt>
          <dd className="text-lg font-semibold tabular-nums">{need(late)}</dd>
        </div>
        {check ? (
          <>
            <div>
              <dt className="text-fg-muted">Thực tế thu mỗi tháng, {RECENT_MONTHS} tháng qua</dt>
              <dd className="text-lg font-semibold tabular-nums">{plainMoney(check.actualMonthly)}</dd>
            </div>
            <div>
              <dt className="text-fg-muted">Dự báo thu mỗi tháng, quý tới</dt>
              <dd className="text-lg font-semibold tabular-nums">{plainMoney(check.forecastMonthly)}</dd>
            </div>
          </>
        ) : null}
      </dl>
      <p className="text-sm leading-relaxed text-fg-muted">
        {check ? `${VERDICT[check.verdict]} ` : ''}Đây là ước tính để chuẩn bị trước, không phải con số chắc chắn.
      </p>
    </div>
  )
}
