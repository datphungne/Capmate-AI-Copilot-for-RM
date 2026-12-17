import { useMemo, useState } from 'react'
import { CheckCircle2, CircleAlert, CircleDashed, Store } from 'lucide-react'
import { AdvisoryNotice, FactChip } from '@/components/shared'
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState, Label, toast } from '@/components/ui'
import { Input, fieldClasses } from '@/components/ui/input'
import { findProduct } from '@/data/catalogue'
import { analyzeCase } from '@/engine'
import { ASOF, addDays } from '@/engine/dates'
import type { Fact } from '@/engine/types'
import { toVnd } from '@/engine/units'
import { DOC_STATEMENT, DOC_TAX } from '@/engine/view'
import { cn } from '@/lib/utils'
import { formatVnd } from '@/lib/format'
import { useCaseStore } from '@/store/caseStore'
import { emptyConsent, useConsentStore } from '@/store/consentStore'
import type { PortalProfile } from './portal-data'
import { addMonthsIso, formatIso, localFact } from './portal-data'
import { FieldError, ReadOnlyBanner, usePortalTo } from './portal-ui'
import { usePermissions } from '@/hooks/usePermissions'
import { useNavigate } from 'react-router'

type PillarStatus = 'ok' | 'partial' | 'missing'

interface Pillar {
  id: string
  title: string
  status: PillarStatus
  summary: string
  detail: string
  fact: Fact
}

const STATUS_VIEW: Readonly<Record<PillarStatus, { label: string; variant: 'success' | 'warning' | 'neutral'; Icon: typeof CheckCircle2 }>> = {
  ok: { label: 'Đã đủ', variant: 'success', Icon: CheckCircle2 },
  partial: { label: 'Cần bổ sung', variant: 'warning', Icon: CircleAlert },
  missing: { label: 'Chưa có', variant: 'neutral', Icon: CircleDashed },
}

function hasDoc(profile: PortalProfile, label: string): boolean {
  return profile.sme.docs.some((d) => d[0] === label && d[1] === 1)
}

function buildPillars(profile: PortalProfile, scopes: { bank: boolean; inv: boolean; cic: boolean }): Pillar[] {
  const { sme, id } = profile
  const inflow = toVnd(sme.in26.reduce((a, b) => a + b, 0))
  const statement = hasDoc(profile, DOC_STATEMENT)
  const tax = hasDoc(profile, DOC_TAX)

  const p1: PillarStatus = !scopes.bank ? 'missing' : statement ? 'ok' : 'partial'
  const p2: PillarStatus = sme.einv !== 1 ? 'missing' : scopes.inv ? 'ok' : 'partial'
  const p3: PillarStatus = tax ? 'ok' : 'missing'
  const p4: PillarStatus = !scopes.cic ? 'missing' : sme.cic <= 2 && sme.odu === 0 ? 'ok' : 'partial'

  return [
    {
      id: 'bank',
      title: 'Tiền vào tài khoản ngân hàng',
      status: p1,
      summary: `Dự kiến thu 26 tuần: ${formatVnd(inflow)}`,
      detail: !scopes.bank
        ? 'Cần bạn cho phép đọc sao kê tài khoản.'
        : statement
          ? 'Đã có sao kê 12 tháng.'
          : 'Đã đọc giao dịch gần đây, còn thiếu sao kê 12 tháng.',
      fact: localFact(`F-${id}-HKD-BANK`, 'Dòng tiền vào dự kiến 26 tuần', inflow, 'VND', 'Tier A', 'Σ expected_weekly_inflow W1..W26'),
    },
    {
      id: 'pos',
      title: 'Bán hàng qua máy POS và hoá đơn điện tử',
      status: p2,
      summary: sme.einv === 1 ? 'Hộ có dùng hoá đơn điện tử' : 'Chưa thấy hoá đơn điện tử',
      detail: sme.einv !== 1 ? 'Dùng hoá đơn điện tử giúp chứng minh doanh thu bán hàng.' : scopes.inv ? 'Đã đọc hoá đơn điện tử.' : 'Cần bạn cho phép đọc hoá đơn điện tử.',
      fact: localFact(`F-${id}-HKD-POS`, 'Dùng hoá đơn điện tử / POS', sme.einv === 1 ? 'Có' : 'Chưa', 'text', 'Tier A'),
    },
    {
      id: 'tax',
      title: 'Thuế theo doanh thu thực tế',
      status: p3,
      summary: `Doanh thu 12 tháng: ${formatVnd(toVnd(sme.rev))}`,
      detail: tax ? 'Đã có tờ khai thuế 12 tháng.' : 'Còn thiếu tờ khai thuế 12 tháng gần nhất.',
      fact: localFact(`F-${id}-HKD-TAX`, 'Doanh thu 12 tháng gần nhất', toVnd(sme.rev), 'VND', tax ? 'Tier B' : 'Tier C'),
    },
    {
      id: 'cic',
      title: 'Lịch sử tín dụng (CIC) và tài sản của chủ hộ',
      status: p4,
      summary: `Nhóm nợ CIC: ${sme.cic}${sme.colv > 0 ? ` · Tài sản: ${formatVnd(toVnd(sme.colv))}` : ''}`,
      detail: !scopes.cic ? 'Cần bạn cho phép đọc dữ liệu CIC.' : sme.cic <= 2 && sme.odu === 0 ? 'Không có nợ quá hạn.' : 'Cần RM trao đổi thêm về lịch sử vay.',
      fact: localFact(`F-${id}-HKD-CIC`, 'Nhóm nợ CIC của chủ hộ', sme.cic, 'score', 'Tier A'),
    },
  ]
}

interface Step {
  key: string
  date: string
  title: string
  body: string
  fact?: Fact
}

const QUESTION_IDS = { pos: 'hkd-q-pos', date: 'hkd-q-date', rev: 'hkd-q-rev' } as const

function QuestionForm({ profile, needsStatement }: { profile: PortalProfile; needsStatement: boolean }) {
  const [pos, setPos] = useState('')
  const [date, setDate] = useState('')
  const [rev, setRev] = useState('')
  const [errors, setErrors] = useState<{ pos?: string; date?: string; rev?: string }>({})
  const [sent, setSent] = useState(false)
  const { permissions, config } = usePermissions()
  const readOnly = !permissions.canManageConsent

  function submit() {
    const next: { pos?: string; date?: string; rev?: string } = {}
    if (pos === '') next.pos = 'Vui lòng chọn một đáp án.'
    if (needsStatement) {
      if (date === '') next.date = 'Vui lòng chọn ngày dự kiến.'
      else if (date < ASOF) next.date = `Ngày phải từ ${formatIso(ASOF)} trở đi.`
    }
    const n = Number(rev.replace(/\D/g, ''))
    if (rev.trim() === '' || !Number.isFinite(n) || n <= 0) next.rev = 'Vui lòng nhập số tiền lớn hơn 0.'
    setErrors(next)
    if (Object.keys(next).length > 0) return
    setSent(true)
    toast.success('Đã gửi câu trả lời cho RM', 'RM sẽ xem lại hồ sơ của bạn. Đây chưa phải quyết định tín dụng.')
  }

  if (sent)
    return (
      <p className="flex items-start gap-2 text-base" role="status">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
        Cảm ơn bạn. Mã hồ sơ {profile.token} đã được chuyển cho RM cùng 3 câu trả lời.
      </p>
    )

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
      className="space-y-5"
    >
      {readOnly ? <ReadOnlyBanner action="gửi câu hỏi" role={config?.shortLabel} /> : null}
      <fieldset disabled={readOnly} className="space-y-5 border-0 p-0">
      <div className="space-y-1">
        <Label htmlFor={QUESTION_IDS.pos} className="text-base">
          1. Hộ của bạn có bán hàng qua máy POS hoặc xuất hoá đơn điện tử không?
        </Label>
        <select
          id={QUESTION_IDS.pos}
          value={pos}
          onChange={(e) => {
            setPos(e.target.value)
            setErrors((x) => ({ ...x, pos: undefined }))
          }}
          aria-invalid={errors.pos ? true : undefined}
          aria-describedby={errors.pos ? 'hkd-q-pos-error' : undefined}
          className={cn(fieldClasses, 'h-12 text-base')}
        >
          <option value="">Chọn đáp án</option>
          <option value="yes">Có</option>
          <option value="partial">Một phần doanh thu</option>
          <option value="no">Chưa</option>
        </select>
        <FieldError id="hkd-q-pos-error" message={errors.pos} />
      </div>

      <div className="space-y-1">
        <Label htmlFor={QUESTION_IDS.date} className="text-base">
          2. {needsStatement ? 'Khi nào bạn có thể bổ sung sao kê tài khoản 12 tháng?' : 'Khi nào bạn có thể gặp RM để cập nhật hồ sơ?'}
        </Label>
        <Input
          id={QUESTION_IDS.date}
          type="date"
          min={ASOF}
          value={date}
          onChange={(e) => {
            setDate(e.target.value)
            setErrors((x) => ({ ...x, date: undefined }))
          }}
          aria-invalid={errors.date ? true : undefined}
          aria-describedby={errors.date ? 'hkd-q-date-error' : undefined}
          className="h-12 text-base"
        />
        <FieldError id="hkd-q-date-error" message={errors.date} />
      </div>

      <div className="space-y-1">
        <Label htmlFor={QUESTION_IDS.rev} className="text-base">
          3. Doanh thu trung bình mỗi tháng gần đây của hộ là bao nhiêu (VND)?
        </Label>
        <Input
          id={QUESTION_IDS.rev}
          inputMode="numeric"
          autoComplete="off"
          value={rev}
          onChange={(e) => {
            setRev(e.target.value)
            setErrors((x) => ({ ...x, rev: undefined }))
          }}
          aria-invalid={errors.rev ? true : undefined}
          aria-describedby={errors.rev ? 'hkd-q-rev-error' : undefined}
          className="h-12 text-base"
        />
        <FieldError id="hkd-q-rev-error" message={errors.rev} />
      </div>

      <Button type="submit" size="lg" variant="accent" className="w-full sm:w-auto" disabled={readOnly}>
        Gửi cho RM
      </Button>
      </fieldset>
    </form>
  )
}

export function HkdPage({ profile, hkdId, onSelect }: { profile: PortalProfile; hkdId: string | null; onSelect: (id: string) => void }) {
  const to = usePortalTo()
  const navigate = useNavigate()
  const consent = useConsentStore((s) => s.byCase[profile.id]) ?? emptyConsent(profile.id)
  const caseState = useCaseStore((s) => s.byCase[profile.id]?.state ?? 'DETECTED')
  const analysis = useMemo(() => analyzeCase(profile.sme), [profile.sme])

  const scopes = { bank: consent.scopes.bank_statements === 'ACTIVE', inv: consent.scopes.e_invoices === 'ACTIVE', cic: consent.scopes.cic === 'ACTIVE' }
  const pillars = useMemo(
    () => buildPillars(profile, scopes),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profile, scopes.bank, scopes.inv, scopes.cic],
  )

  if (profile.kind !== 'hkd') {
    return (
      <EmptyState
        icon={Store}
        title="Trang này dành cho hộ kinh doanh"
        description="Hồ sơ đang chọn là doanh nghiệp. Hãy chọn hồ sơ hộ kinh doanh để xem Bản xem đơn giản."
        actionLabel={hkdId ? 'Chọn hồ sơ hộ kinh doanh' : undefined}
        onAction={hkdId ? () => onSelect(hkdId) : undefined}
      />
    )
  }

  const { regime, weights, forecast } = analysis
  const w = (n: number) => Math.round(n * 100)
  const weightText = `${w(weights.C)}/${w(weights.T)}/${w(weights.R)}/${w(weights.E)}`
  const missingStatement = !hasDoc(profile, DOC_STATEMENT)
  const missingTax = !hasDoc(profile, DOC_TAX)
  const okCount = pillars.filter((p) => p.status === 'ok').length

  const hkdProducts = analysis.products.filter((p) => {
    const prod = findProduct(p.productId)
    return prod !== undefined && prod.segment !== 'doanh_nghiep' && p.inScope && p.overall === 'PASS'
  })
  const minMonths = Math.min(
    ...analysis.products
      .map((p) => findProduct(p.productId))
      .filter((p) => p !== undefined && p.segment !== 'doanh_nghiep' && p.scope === 'tu_van_vpbank')
      .map((p) => p?.minMonths ?? 0),
  )

  const steps: Step[] = [{ key: 'today', date: ASOF, title: 'Hôm nay', body: `Hồ sơ có ${okCount}/4 nhóm thông tin đã đủ. Cách chấm hiện tại: ${regime.labelVi}.` }]
  if (!scopes.bank || !scopes.inv || !scopes.cic)
    steps.push({ key: 'consent', date: addDays(ASOF, 1), title: 'Cho phép đọc dữ liệu', body: 'Cấp đủ 3 phạm vi đồng ý để hệ thống đọc sao kê, hoá đơn điện tử và CIC.' })
  if (missingStatement) steps.push({ key: 'statement', date: addDays(ASOF, 7), title: 'Bổ sung sao kê tài khoản 12 tháng', body: 'Tải lên ở mục Tải tài liệu hoặc mang đến RM.' })
  if (missingTax) steps.push({ key: 'tax', date: addDays(ASOF, 14), title: 'Bổ sung tờ khai thuế 12 tháng gần nhất', body: 'Tờ khai theo doanh thu thực tế giúp chứng minh thu nhập.' })
  if (Number.isFinite(minMonths) && profile.sme.mo < minMonths)
    steps.push({ key: 'months', date: addMonthsIso(ASOF, Math.ceil(minMonths - profile.sme.mo)), title: 'Đủ thời gian hoạt động tối thiểu', body: `Cần ${minMonths} tháng hoạt động. Hiện hộ đã hoạt động ${Math.floor(profile.sme.mo)} tháng.` })
  steps.push({ key: 'review', date: addDays(ASOF, 21), title: 'RM xem xét lại hồ sơ', body: 'Khi đủ chứng từ, cách chấm có thể chuyển sang mức chuẩn.' })
  if (forecast.criticalDate)
    steps.push({
      key: 'critical',
      date: forecast.criticalDate,
      title: 'Ngày dòng tiền cần chú ý',
      body: `Số tiền cần bổ sung ước tính: ${formatVnd(forecast.nCeil)}.`,
      fact: analysis.facts.get(forecast.factIds.N) ?? localFact(forecast.factIds.N, 'Số tiền cần bổ sung', forecast.nCeil, 'VND', 'Tier A'),
    })
  const ordered = steps.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-xl">4 nhóm thông tin giúp RM hiểu hộ của bạn</CardTitle>
            <Badge variant="secondary" className="text-sm">
              0 sản phẩm doanh nghiệp
            </Badge>
          </div>
          <CardDescription className="text-base">
            Từ 01/01/2026, hộ kinh doanh đóng thuế theo doanh thu thực tế. Vì vậy hệ thống xem 4 nhóm thông tin dưới đây thay cho báo cáo tài chính.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {pillars.map((p) => {
              const view = STATUS_VIEW[p.status]
              return (
                <li key={p.id} className="space-y-2 rounded-lg border border-border-subtle bg-surface-raised p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="text-base font-semibold">{p.title}</h3>
                    <Badge variant={view.variant} className="text-sm">
                      <view.Icon className="size-3.5" aria-hidden="true" />
                      {view.label}
                    </Badge>
                  </div>
                  <p className="text-lg font-semibold tabular-nums">{p.summary}</p>
                  <p className="text-base text-fg-muted">{p.detail}</p>
                  <FactChip fact={p.fact} />
                </li>
              )
            })}
          </ul>
          <div className="rounded-lg bg-surface-sunken p-4 text-base">
            <p className="font-semibold">
              Cách chấm: {regime.labelVi} · {weightText}
            </p>
            <p className="mt-1 text-fg-muted">
              Thứ tự: Chi phí / Thời điểm / Khả năng trả / Bằng chứng. Khi thiếu chứng từ, phần Bằng chứng được tính nặng hơn (30%).
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-xl">3 câu hỏi ngắn</CardTitle>
          <CardDescription className="text-base">Trả lời để RM có thể làm rõ hồ sơ nhanh hơn.</CardDescription>
        </CardHeader>
        <CardContent>
          <QuestionForm profile={profile} needsStatement={missingStatement} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Lộ trình đủ điều kiện</CardTitle>
          <CardDescription className="text-base">Các bước và ngày dự kiến. Ngày tính từ {formatIso(ASOF)}.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <ol className="relative space-y-5 border-l-2 border-border-strong pl-6">
            {ordered.map((s) => (
              <li key={s.key} className="relative">
                <span aria-hidden="true" className="absolute -left-[31px] top-1.5 size-4 rounded-full border-2 border-secondary bg-surface-raised" />
                <p className="text-sm font-semibold tabular-nums text-accent">{formatIso(s.date)}</p>
                <p className="text-lg font-semibold">{s.title}</p>
                <p className="text-base text-fg-muted">{s.body}</p>
                {s.fact ? (
                  <div className="mt-1">
                    <FactChip fact={s.fact} />
                  </div>
                ) : null}
              </li>
            ))}
          </ol>

          {caseState === 'RELEASED' ? (
            <div className="space-y-2">
              <h3 className="text-base font-semibold">Gói phù hợp hộ kinh doanh (tham khảo)</h3>
              {hkdProducts.length === 0 ? (
                <p className="text-base text-fg-muted">Hiện chưa có gói phù hợp. Hoàn thành các bước trên để RM xem xét lại.</p>
              ) : (
                <ul className="space-y-2">
                  {hkdProducts.slice(0, 3).map((p) => (
                    <li key={p.productId} className="rounded-lg border border-border-subtle p-3 text-base">
                      {p.name}
                    </li>
                  ))}
                </ul>
              )}
              <AdvisoryNotice />
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-base text-fg-muted">RM sẽ gửi gợi ý gói phù hợp sau khi xem xét xong hồ sơ. Gợi ý chỉ hiện ở Tổng quan khi đã được gửi.</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button size="lg" variant="accent" onClick={() => navigate(to('/upload'))}>
                  Tải tài liệu bổ sung
                </Button>
                <Button size="lg" variant="outline" onClick={() => navigate(to('/consent'))}>
                  Quản lý đồng ý
                </Button>
              </div>
              <AdvisoryNotice compact />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
