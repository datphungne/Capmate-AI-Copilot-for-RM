import { useMemo, useState } from 'react'
import { FileUp, Lightbulb, MessageSquareText, PiggyBank, RotateCcw, ShieldCheck } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { Badge, Button, Card, CardContent, EmptyState, Label, Slider } from '@/components/ui'
import { findProduct } from '@/data/catalogue'
import { analyzeCase, whatIf } from '@/engine'
import type { CaseAnalysis } from '@/engine'
import { ASOF, weekEnd, weekStart } from '@/engine/dates'
import { formatVnd } from '@/lib/format'
import { useCaseStore } from '@/store/caseStore'
import { CONSENT_SCOPES, emptyConsent, isConsentActive, useConsentStore } from '@/store/consentStore'
import { ForecastChart } from './forecast-chart'
import { PortalHero } from './portal-hero'
import { AskRmCard } from './ask-rm-card'
import { CapacityMapCard } from '@/features/capacity/capacity-map'
import { buildCapacityMap } from '@/features/capacity/capacity-model'
import type { PortalProfile } from './portal-data'
import { PLAIN_SCOPE, formatDayMonth, formatRange, plainMoney } from './portal-data'
import { DisclosureCard, Helper, KeyCard, QuietAdvisory, ScopeStatusBadge, usePortalTo } from './portal-ui'

interface Conclusion {
  text: string
  tone: 'ok' | 'warn'
}

function buildConclusion(a: CaseAnalysis, released: boolean): Conclusion {
  const f = a.forecast
  if (f.N <= 0) {
    return {
      tone: 'ok',
      text: `Tin vui: tiền của bạn đủ dùng trong 26 tuần tới. Lúc thấp nhất vẫn còn khoảng ${plainMoney(f.minB)}.`,
    }
  }
  const week = f.firstNegWeek ?? f.minWeek
  const range = formatRange(weekStart(week), weekEnd(week))
  const by = f.criticalDate ? ` trước ngày ${formatDayMonth(f.criticalDate)}` : ''
  const prepare = released ? ` Bạn nên chuẩn bị khoảng ${plainMoney(f.nCeil)}${by}.` : ` Bạn nên chuẩn bị thêm khoảng ${plainMoney(f.nCeil)}${by}.`
  if (f.F > 0) return { tone: 'warn', text: `Tuần ${range}, tiền của bạn có thể hơi căng.${prepare}` }
  return { tone: 'warn', text: `Tiền vẫn đủ chi, chỉ có vài tuần xuống gần mức an toàn (tuần ${range}).${prepare}` }
}

function chartSummary(a: CaseAnalysis, sim: CaseAnalysis | null): string {
  const f = (sim ?? a).forecast
  const when = formatRange(weekStart(f.minWeek), weekEnd(f.minWeek))
  return `Biểu đồ số dư tiền 26 tuần tới từ ngày ${formatDayMonth(ASOF)}. Thấp nhất khoảng ${plainMoney(f.minB)} vào tuần ${when}. Mức an toàn là ${plainMoney(f.S)}.${sim ? ' Đây là kết quả thử tình huống.' : ''}`
}

function KeyNumbers({ analysis }: { analysis: CaseAnalysis }) {
  const f = analysis.forecast
  const fact = (id: string) => analysis.facts.get(id)
  const short = f.firstNegWeek !== null
  const week = f.firstNegWeek ?? f.minWeek
  const range = formatRange(weekStart(week), weekEnd(week))
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <KeyCard
        label="Số tiền cần chuẩn bị"
        value={f.nCeil > 0 ? plainMoney(f.nCeil) : 'Chưa cần'}
        sub={f.nCeil > 0 ? `Đã gồm khoản dự phòng an toàn ${plainMoney(f.S)}.` : 'Tiền của bạn đủ dùng trong 26 tuần tới.'}
        fact={fact(f.factIds.N)}
        factId={f.factIds.N}
      />
      <KeyCard
        label={short ? 'Tuần có thể căng tiền' : 'Lúc tiền xuống thấp nhất'}
        value={range}
        sub={short ? `Lúc căng nhất cần thêm khoảng ${plainMoney(-f.minB)}.` : `Còn khoảng ${plainMoney(f.minB)}.`}
        tone={short ? 'danger' : 'default'}
        fact={fact(f.factIds.minB)}
        factId={f.factIds.minB}
      />
      <KeyCard
        label="Hạn trả"
        value={f.criticalDate ? formatDayMonth(f.criticalDate) : 'Chưa có'}
        sub={f.criticalDate ? (f.slackDays !== null && f.slackDays >= 0 ? `Còn ${f.slackDays} ngày.` : 'Đã đến hạn.') : 'Chưa có khoản nào đến hạn gấp.'}
        fact={fact(f.factIds.slack)}
        factId={f.factIds.slack}
      />
    </div>
  )
}

function AdviceCard({ profile, analysis }: { profile: PortalProfile; analysis: CaseAnalysis }) {
  const state = useCaseStore((s) => s.byCase[profile.id]?.state ?? 'DETECTED')
  const draft = useCaseStore((s) => s.byCase[profile.id]?.draftText ?? null)

  if (state !== 'RELEASED') {
    return (
      <Card variant="sunken" className="flex items-start gap-3 p-5" id="loi-khuyen">
        <Lightbulb className="mt-0.5 size-5 shrink-0 text-fg-muted" aria-hidden="true" />
        <div className="space-y-1">
          <p className="text-base font-semibold">Chuyên viên đang chuẩn bị lời khuyên cho bạn</p>
          <p className="text-[15px] leading-relaxed text-fg-muted">Chuyên viên của bạn sẽ gửi lời khuyên vào đây. Bạn gửi đủ giấy tờ thì chuyên viên tư vấn được nhanh và sát hơn.</p>
        </div>
      </Card>
    )
  }

  const head = analysis.headline
  const total = head ? head.components.reduce((a, c) => a + c.q, 0) : 0
  const cost = head ? head.components.reduce((a, c) => a + c.cost, 0) : 0
  return (
    <Card className="space-y-4 p-5 sm:p-6" id="loi-khuyen" tabIndex={-1}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold tracking-tight">Lời khuyên từ chuyên viên</h2>
        <Badge variant="success">Đã gửi cho bạn</Badge>
      </div>
      {head ? (
        <p className="text-base leading-relaxed">
          Chuyên viên gợi ý bạn tham khảo {head.components.length > 1 ? `${head.components.length} cách` : '1 cách'} vay, tổng khoảng <strong className="tabular-nums">{plainMoney(total)}</strong>, chi phí ước tính{' '}
          <strong className="tabular-nums">{plainMoney(cost)}</strong>.
        </p>
      ) : (
        <p className="text-base leading-relaxed">Hiện chưa có cách vay nào phù hợp. Chuyên viên sẽ trao đổi các hướng khác với bạn.</p>
      )}
      <details className="group rounded-lg border border-border-subtle">
        <summary className="flex min-h-11 cursor-pointer items-center px-4 text-[15px] font-semibold marker:content-none focus-visible:outline-2 focus-visible:outline-ring">Xem chi tiết</summary>
        <div className="space-y-3 border-t border-border-subtle p-4">
          {head ? (
            <ul className="space-y-3">
              {head.components.map((c) => (
                <li key={c.productId} className="rounded-lg bg-surface-sunken p-4">
                  <p className="text-base font-semibold">{findProduct(c.productId)?.name ?? c.productId}</p>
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
                </li>
              ))}
            </ul>
          ) : null}
          <p className="text-[15px] leading-relaxed text-fg-muted">{analysis.decisionReason}</p>
          {draft ? <p className="whitespace-pre-line rounded-lg bg-surface-sunken p-4 text-[15px] leading-relaxed">{draft}</p> : null}
        </div>
      </details>
    </Card>
  )
}

function maxExtraCost(profile: PortalProfile): { max: number; step: number } {
  return profile.kind === 'hkd' ? { max: 50_000_000, step: 1_000_000 } : { max: 500_000_000, step: 10_000_000 }
}

interface TryItProps {
  profile: PortalProfile
  base: CaseAnalysis
  sim: CaseAnalysis | null
  weeks: number
  extra: number
  onWeeks: (n: number) => void
  onExtra: (n: number) => void
}

function TryScenario({ profile, base, sim, weeks, extra, onWeeks, onExtra }: TryItProps) {
  const { max, step } = maxExtraCost(profile)
  const changed = sim !== null
  const parts: string[] = []
  if (weeks > 0) parts.push(`khách trả chậm thêm ${weeks} tuần`)
  if (extra > 0) parts.push(`phát sinh thêm ${plainMoney(extra)} chi phí`)
  const result = sim
    ? `Nếu ${parts.join(' và ')}, bạn cần chuẩn bị khoảng ${plainMoney(sim.forecast.nCeil)} (hiện tại: ${plainMoney(base.forecast.nCeil)}).`
    : 'Kéo thanh bên dưới để xem tiền có đủ không. Kết quả chỉ để tham khảo, không thay đổi dữ liệu thật.'

  return (
    <DisclosureCard title="Thử tình huống" hint="Nếu khách trả chậm hoặc có chi phí bất ngờ thì sao?">
      <div className="space-y-6">
        <div className="space-y-1">
          <div className="flex items-baseline justify-between gap-2">
            <Label className="text-base">Khách trả chậm thêm</Label>
            <span className="text-base font-semibold tabular-nums">{weeks} tuần</span>
          </div>
          <Slider className="py-4" thumbLabels={['Khách trả chậm thêm (tuần)']} min={0} max={8} step={1} value={[weeks]} onValueChange={(v) => onWeeks(v[0] ?? 0)} />
        </div>
        <div className="space-y-1">
          <div className="flex items-baseline justify-between gap-2">
            <Label className="text-base">Chi phí phát sinh thêm</Label>
            <span className="text-base font-semibold tabular-nums">{formatVnd(extra)}</span>
          </div>
          <Slider className="py-4" thumbLabels={['Chi phí phát sinh thêm']} min={0} max={max} step={step} value={[extra]} onValueChange={(v) => onExtra(v[0] ?? 0)} />
        </div>
      </div>
      <p role="status" className="rounded-lg bg-accent-soft p-4 text-[15px] leading-relaxed text-fg">
        {result}
      </p>
      <div>
        <Button
          variant="outline"
          size="lg"
          disabled={!changed}
          onClick={() => {
            onWeeks(0)
            onExtra(0)
          }}
        >
          <RotateCcw aria-hidden="true" />
          Đặt lại
        </Button>
      </div>
    </DisclosureCard>
  )
}

function ConsentRow({ profile }: { profile: PortalProfile }) {
  const to = usePortalTo()
  const record = useConsentStore((s) => s.byCase[profile.id]) ?? emptyConsent(profile.id)
  const on = CONSENT_SCOPES.filter((s) => record.scopes[s] === 'ACTIVE').length
  return (
    <Card variant="sunken" className="p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-2">
          <p className="flex items-center gap-2 text-base font-semibold">
            <ShieldCheck className="size-5 text-accent" aria-hidden="true" />
            Quyền chia sẻ dữ liệu: {on}/3 đang bật
          </p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {CONSENT_SCOPES.map((scope) => (
              <li key={scope} className="flex items-center gap-1.5 text-sm text-fg-muted">
                {PLAIN_SCOPE[scope]}: <ScopeStatusBadge status={record.scopes[scope]} className="font-medium" />
              </li>
            ))}
          </ul>
        </div>
        <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
          <Link to={to('/consent')}>Xem quyền chia sẻ</Link>
        </Button>
      </div>
    </Card>
  )
}

export function OverviewPage({ profile }: { profile: PortalProfile }) {
  const to = usePortalTo()
  const navigate = useNavigate()
  const consentOk = useConsentStore((s) => isConsentActive(s.byCase[profile.id]))
  const state = useCaseStore((s) => s.byCase[profile.id]?.state ?? 'DETECTED')
  const analysis = useMemo(() => analyzeCase(profile.sme), [profile.sme])
  const [weeks, setWeeks] = useState(0)
  const [extra, setExtra] = useState(0)

  const sim = useMemo<CaseAnalysis | null>(() => {
    if (weeks === 0 && extra === 0) return null
    return whatIf(profile.sme, {
      inflowShiftWeeks: weeks,
      cashDeltas: extra > 0 ? [{ week: 2, amount: -extra, label: 'Chi phí phát sinh' }] : [],
    })
  }, [profile.sme, weeks, extra])

  const released = state === 'RELEASED'
  const conclusion = buildConclusion(analysis, released)
  const needsDocs = analysis.docs.missing.length > 0 || profile.id === 'SME0001'

  function showAdvice() {
    const el = document.getElementById('loi-khuyen')
    el?.scrollIntoView({ block: 'start' })
    el?.focus()
  }

  return (
    <div className="space-y-6">
      <PortalHero
        analysis={analysis}
        consentOk={consentOk}
        state={state}
        token={profile.token}
        headline={consentOk ? conclusion.text : 'Bạn cần bật quyền chia sẻ dữ liệu thì chúng tôi mới dự báo được dòng tiền.'}
      />

      {consentOk ? (
        <>
          <KeyNumbers analysis={analysis} />

          <Card className="p-5 sm:p-6">
            <h2 className="text-lg font-semibold tracking-tight">Tiền của bạn trong 26 tuần tới</h2>
            <p className="mb-4 mt-1 text-sm text-fg-muted">Tính từ ngày {formatDayMonth(ASOF)}. Chạm vào biểu đồ để xem từng ngày.</p>
            <ForecastChart baseline={analysis.forecast.B} simulated={sim?.forecast.B} safeLevel={analysis.forecast.S} summary={chartSummary(analysis, sim)} />
          </Card>

          <div className="space-y-2">
            {released ? (
              <Button size="lg" className="w-full sm:w-auto" onClick={showAdvice}>
                <Lightbulb aria-hidden="true" />
                Xem lời khuyên
              </Button>
            ) : (
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link to={to('/upload')}>
                  <FileUp aria-hidden="true" />
                  {needsDocs ? 'Bổ sung giấy tờ' : 'Gửi thêm giấy tờ'}
                </Link>
              </Button>
            )}
            <Helper>Chưa phải cam kết vay. Bạn có thể thay đổi sau.</Helper>
          </div>
        </>
      ) : (
        <Card>
          <CardContent className="p-5 pt-5 sm:p-6">
            <EmptyState
              icon={ShieldCheck}
              title="Chưa thể hiển thị dự báo dòng tiền"
              description="Hãy bật 3 quyền chia sẻ dữ liệu. Bạn có thể tắt lại bất cứ lúc nào, và chúng tôi không đọc gì khi chưa có phép của bạn."
              actionLabel="Bật quyền chia sẻ"
              onAction={() => navigate(to('/consent'))}
            />
          </CardContent>
        </Card>
      )}

      {consentOk && analysis.forecast.N <= 0 ? (
        <Card variant="sunken" className="flex items-start gap-3 p-5">
          <PiggyBank className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-base font-semibold">Tiền dư cũng có thể làm việc cho bạn</p>
            <p className="text-[15px] leading-relaxed text-fg-muted">Khi chưa cần vay, chuyên viên vẫn có thể gợi ý cách để phần tiền dư sinh lời, thu tiền khách nhanh hơn hoặc giữ hạn mức làm dự phòng. Cứ hỏi chuyên viên khi bạn muốn.</p>
          </div>
        </Card>
      ) : null}

      {consentOk ? (
        <CapacityMapCard
          audience="sme"
          model={buildCapacityMap({ sme: profile.sme, need: analysis.forecast.N, ocrVerified: false, stockCertified: false })}
          caution={analysis.p08.triggered ? 'Lúc này vay thêm chưa giúp được bạn: chi phí đang cao hơn lãi. Chuyên viên sẽ cùng bạn tìm cách tăng lãi trước.' : null}
        />
      ) : null}

      <Card className="p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <h2 className="flex items-center gap-2 text-base font-semibold text-fg">
              <MessageSquareText className="size-5 shrink-0 text-accent" aria-hidden="true" />
              Hỏi đáp trực tiếp với Trợ lý AI
            </h2>
            <p className="text-[15px] leading-relaxed text-fg-muted">
              Hỏi nhanh về dòng tiền 26 tuần, thử tình huống khách trả chậm, kiểm tra giấy tờ cần tải lên hoặc các cách xử lý không cần vay.
            </p>
          </div>
          <Button asChild variant="outline" size="lg" className="w-full shrink-0 sm:w-auto">
            <Link to={to('/chat')}>
              <MessageSquareText aria-hidden="true" />
              Hỏi trợ lý AI
            </Link>
          </Button>
        </div>
      </Card>

      <AdviceCard profile={profile} analysis={analysis} />

      {!released ? <AskRmCard profile={profile} /> : null}

      {consentOk ? <TryScenario profile={profile} base={analysis} sim={sim} weeks={weeks} extra={extra} onWeeks={setWeeks} onExtra={setExtra} /> : null}

      <ConsentRow profile={profile} />

      <QuietAdvisory />
    </div>
  )
}
