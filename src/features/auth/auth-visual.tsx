import { CalendarClock } from 'lucide-react'
import { AdvisoryNotice, StatusBadge } from '@/components/shared'
import { ErrorState, Skeleton } from '@/components/ui'
import { BlurFade } from '@/components/ui/magic'
import { daysFromAsof, fmtDate } from '@/engine/dates'
import { vndShort } from '@/engine/text'
import { CashChart } from '@/features/landing/cash-chart'
import { useDemoAnalyses } from '@/features/landing/use-demo-analyses'

const CARD = 'rounded-card border border-border bg-elevated p-4 shadow-md'

/** Right-hand product visual: layered mini cards built from the real engine output. */
export function AuthVisual() {
  const { state, retry } = useDemoAnalyses()
  return (
    <div className="relative flex h-full flex-col justify-center overflow-hidden bg-sunken px-10 py-12 xl:px-16">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-70 [mask-image:radial-gradient(ellipse_at_center,#000,transparent_80%)]"
        style={{ backgroundImage: 'linear-gradient(var(--border-subtle) 1px, transparent 1px), linear-gradient(90deg, var(--border-subtle) 1px, transparent 1px)', backgroundSize: '32px 32px' }}
      />
      <div className="relative mx-auto w-full max-w-lg">
        <BlurFade>
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">Một buổi sáng của RM</p>
          <h2 className="mt-2 text-3xl font-display text-fg">Danh sách ưu tiên đã xếp sẵn. Bạn chỉ cần mở hồ sơ gấp nhất.</h2>
        </BlurFade>
        {state.status === 'error' ? (
          <ErrorState title="Không tải được số liệu minh họa" description={state.message} onRetry={retry} className="mt-8 py-8" />
        ) : state.status === 'loading' ? (
          <div role="status" aria-busy="true" aria-label="Đang tải" className="mt-8 space-y-4">
            <Skeleton className="h-40 rounded-card" />
            <Skeleton className="h-44 rounded-card" />
          </div>
        ) : (
          (() => {
            const main = state.cases.find((c) => c.id === 'SME0001') ?? state.cases[0]
            if (!main) return null
            return (
              <div className="mt-8 space-y-4">
                <BlurFade delay={0.08} className="mr-10">
                  <section aria-label="Danh sách ưu tiên" className={CARD}>
                    <h3 className="text-sm font-semibold text-fg">Ưu tiên hôm nay</h3>
                    <ul className="mt-3 space-y-2">
                      {state.cases.slice(0, 3).map((c) => {
                        const d = c.base.forecast.criticalDate
                        const pr = c.base.triage.priority
                        return (
                          <li key={c.id} className="flex items-center gap-3 rounded-input bg-panel px-3 py-2 text-xs">
                            <span className="w-16 font-semibold text-fg">{c.token}</span>
                            <span className="flex flex-1 items-center gap-1 text-fg-muted">
                              <CalendarClock className="size-3.5" aria-hidden />
                              <span className="font-figure tabular-nums">{d ? `${fmtDate(d)} · còn ${daysFromAsof(d)} ngày` : 'Chưa có hạn trả'}</span>
                            </span>
                            {pr ? <StatusBadge kind="priority" value={pr} route={c.base.triage.route} compact /> : null}
                            <span className="w-14 text-right font-figure tabular-nums text-fg">{vndShort(c.base.forecast.nCeil)}</span>
                          </li>
                        )
                      })}
                    </ul>
                  </section>
                </BlurFade>
                <BlurFade delay={0.16} className="ml-10">
                  <section aria-label="Dự báo dòng tiền" className={CARD}>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-fg">Dòng tiền 26 tuần</h3>
                      <span className="text-xs text-fg-muted">{main.token}</span>
                    </div>
                    <div className="mt-2">
                      <CashChart forecast={main.base.forecast} label={main.token} compact />
                    </div>
                    <p className="mt-1 text-xs text-fg-muted">
                      Thấp nhất <span className="font-figure tabular-nums text-fg">{vndShort(main.base.forecast.minB)}</span> ở tuần {main.base.forecast.minWeek}, cần bù{' '}
                      <span className="font-figure tabular-nums text-fg">{vndShort(main.base.forecast.nCeil)}</span>.
                    </p>
                  </section>
                </BlurFade>
                <BlurFade delay={0.24} className="mr-6">
                  <AdvisoryNotice className="bg-elevated shadow-md" />
                </BlurFade>
              </div>
            )
          })()
        )}
      </div>
    </div>
  )
}
