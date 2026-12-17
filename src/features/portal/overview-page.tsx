import { useMemo, useState } from 'react'
import { FileUp, Lightbulb, RotateCcw, ShieldCheck } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { AdvisoryNotice, FactChip } from '@/components/shared'
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState, Label, Slider } from '@/components/ui'
import { findProduct } from '@/data/catalogue'
import { analyzeCase, whatIf } from '@/engine'
import type { CaseAnalysis } from '@/engine'
import { formatVnd } from '@/lib/format'
import { CASE_STATE_LABELS, useCaseStore } from '@/store/caseStore'
import { CONSENT_SCOPES, SCOPE_LABELS, emptyConsent, isConsentActive, useConsentStore } from '@/store/consentStore'
import { ForecastChart } from './forecast-chart'
import type { PortalProfile } from './portal-data'
import { Metric, ScopeStatusBadge, usePortalTo } from './portal-ui'

function ConsentSummary({ profile }: { profile: PortalProfile }) {
  const to = usePortalTo()
  const record = useConsentStore((s) => s.byCase[profile.id]) ?? emptyConsent(profile.id)
  const active = isConsentActive(record)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xl">
          <ShieldCheck className="size-5 text-secondary" aria-hidden="true" />
          Đồng ý chia sẻ dữ liệu
        </CardTitle>
        <CardDescription className="text-base">
          {active ? 'Cả 3 phạm vi đang được phép. Bạn có thể dừng bất cứ lúc nào.' : 'Chưa đủ 3 phạm vi. Hệ thống không đọc dữ liệu của bạn khi chưa đủ đồng ý.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="space-y-2">
          {CONSENT_SCOPES.map((scope) => (
            <li key={scope} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-base">{SCOPE_LABELS[scope]}</span>
              <ScopeStatusBadge status={record.scopes[scope]} />
            </li>
          ))}
        </ul>
        <p className="text-sm text-fg-muted">Phiên bản đồng ý: consent-v{record.version}</p>
        <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
          <Link to={to('/consent')}>Quản lý đồng ý</Link>
        </Button>
      </CardContent>
    </Card>
  )
}

function AdviceCard({ profile, analysis }: { profile: PortalProfile; analysis: CaseAnalysis }) {
  const state = useCaseStore((s) => s.byCase[profile.id]?.state ?? 'DETECTED')
  const draft = useCaseStore((s) => s.byCase[profile.id]?.draftText ?? null)
  const to = usePortalTo()
  const navigate = useNavigate()

  if (state !== 'RELEASED') {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Gợi ý từ chuyên viên quan hệ khách hàng (RM)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <EmptyState
            icon={Lightbulb}
            title="RM đang xem xét hồ sơ của bạn"
            description={`Trạng thái hiện tại: ${CASE_STATE_LABELS[state]}. Gợi ý chỉ hiện ở đây sau khi RM xem xét xong và gửi cho bạn. Bạn có thể xem lại phần đồng ý hoặc tải thêm tài liệu để RM xử lý nhanh hơn.`}
            actionLabel="Quản lý đồng ý"
            onAction={() => navigate(to('/consent'))}
          />
          <div className="flex justify-center">
            <Button asChild variant="outline" size="lg">
              <Link to={to('/upload')}>
                <FileUp aria-hidden="true" />
                Tải tài liệu
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  const head = analysis.headline
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-xl">Gợi ý từ RM</CardTitle>
          <Badge variant="success">Đã gửi cho bạn</Badge>
        </div>
        <CardDescription className="text-base">{analysis.decisionReason}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {head ? (
          <ul className="space-y-3">
            {head.components.map((c) => {
              const product = findProduct(c.productId)
              return (
                <li key={c.productId} className="rounded-lg border border-border-subtle bg-surface-sunken p-4">
                  <p className="text-base font-semibold">{product?.name ?? c.productId}</p>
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
              )
            })}
          </ul>
        ) : (
          <p className="text-base">Hiện chưa có phương án vay phù hợp. RM sẽ trao đổi các cách khác với bạn.</p>
        )}
        {draft ? <p className="whitespace-pre-line rounded-lg bg-surface-sunken p-4 text-base">{draft}</p> : null}
        <AdvisoryNotice />
      </CardContent>
    </Card>
  )
}

function maxExtraCost(profile: PortalProfile): { max: number; step: number } {
  return profile.kind === 'hkd' ? { max: 50_000_000, step: 1_000_000 } : { max: 500_000_000, step: 10_000_000 }
}

function SimpleWhatIf({ profile, base }: { profile: PortalProfile; base: CaseAnalysis }) {
  const [weeks, setWeeks] = useState(0)
  const [extra, setExtra] = useState(0)
  const { max, step } = maxExtraCost(profile)
  const changed = weeks !== 0 || extra !== 0

  const sim = useMemo<CaseAnalysis | null>(() => {
    if (!changed) return null
    return whatIf(profile.sme, {
      inflowShiftWeeks: weeks,
      cashDeltas: extra > 0 ? [{ week: 2, amount: -extra, label: 'Chi phí phát sinh' }] : [],
    })
  }, [profile.sme, weeks, extra, changed])

  const shown = sim ?? base
  const f = shown.forecast
  const summary = `Số dư thấp nhất ${formatVnd(f.minB)} vào tuần ${f.minWeek}.${sim ? ' Đây là kết quả Mô phỏng.' : ''}`

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-xl">Dòng tiền 26 tuần tới</CardTitle>
          {sim ? <Badge variant="warning">Mô phỏng</Badge> : null}
        </div>
        <CardDescription className="text-base">
          Kéo hai thanh bên dưới để xem tiền có đủ không nếu khách trả chậm hoặc phát sinh thêm chi phí. Kết quả chỉ để tham khảo và không thay đổi dữ liệu thật.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <ForecastChart baseline={base.forecast.B} simulated={sim?.forecast.B} summary={summary} />

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <Label id="wi-weeks" className="text-base">
                Khách hàng trả chậm
              </Label>
              <span className="text-base font-semibold tabular-nums">{weeks} tuần</span>
            </div>
            <Slider thumbLabels={["Khách hàng trả chậm (tuần)"]} min={0} max={8} step={1} value={[weeks]} onValueChange={(v) => setWeeks(v[0] ?? 0)} />
          </div>
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <Label id="wi-extra" className="text-base">
                Chi phí phát sinh thêm
              </Label>
              <span className="text-base font-semibold tabular-nums">{formatVnd(extra)}</span>
            </div>
            <Slider thumbLabels={["Chi phí phát sinh thêm"]} min={0} max={max} step={step} value={[extra]} onValueChange={(v) => setExtra(v[0] ?? 0)} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Metric label="Số dư thấp nhất" value={formatVnd(f.minB)} fact={shown.facts.get(f.factIds.minB)} factId={f.factIds.minB} />
          <Metric label="Rơi vào tuần" value={`Tuần ${f.minWeek}`} fact={shown.facts.get(f.factIds.minB)} factId={f.factIds.minB} />
          <Metric label="Cần bổ sung ước tính" value={formatVnd(f.nCeil)} fact={shown.facts.get(f.factIds.N)} factId={f.factIds.N} />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            size="lg"
            disabled={!changed}
            onClick={() => {
              setWeeks(0)
              setExtra(0)
            }}
          >
            <RotateCcw aria-hidden="true" />
            Đặt lại
          </Button>
          <span className="text-sm text-fg-muted">
            Mã số liệu gốc: <FactChip fact={base.facts.get(base.forecast.factIds.minB)} id={base.forecast.factIds.minB} />
          </span>
        </div>
        <AdvisoryNotice compact />
      </CardContent>
    </Card>
  )
}

export function OverviewPage({ profile }: { profile: PortalProfile }) {
  const to = usePortalTo()
  const navigate = useNavigate()
  const consentOk = useConsentStore((s) => isConsentActive(s.byCase[profile.id]))
  const analysis = useMemo(() => analyzeCase(profile.sme), [profile.sme])

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ConsentSummary profile={profile} />
        <AdviceCard profile={profile} analysis={analysis} />
      </div>
      {consentOk ? (
        <SimpleWhatIf profile={profile} base={analysis} />
      ) : (
        <Card>
          <CardContent className="pt-5">
            <EmptyState
              title="Chưa thể hiển thị dự báo dòng tiền"
              description="Dự báo cần đủ 3 phạm vi đồng ý. Khi bạn cho phép, biểu đồ và phần Mô phỏng sẽ hiện ở đây."
              actionLabel="Cấp đồng ý"
              onAction={() => navigate(to('/consent'))}
            />
          </CardContent>
        </Card>
      )}
    </div>
  )
}
