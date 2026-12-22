import { businessName } from '@/data/business-names'
import { useMemo, useState } from 'react'
import { CheckCircle2, CircleAlert, Store } from 'lucide-react'
import { Link } from 'react-router'
import { Badge, Button, Card, EmptyState, Label, toast } from '@/components/ui'
import { Input, fieldClasses } from '@/components/ui/input'
import { findProduct } from '@/data/catalogue'
import { analyzeCase } from '@/engine'
import { ASOF, addDays, weekEnd, weekStart } from '@/engine/dates'
import type { Fact } from '@/engine/types'
import { toVnd } from '@/engine/units'
import { DOC_STATEMENT, DOC_TAX } from '@/engine/view'
import { cn } from '@/lib/utils'
import { useCaseStore } from '@/store/caseStore'
import { emptyConsent, useConsentStore } from '@/store/consentStore'
import type { PortalProfile } from './portal-data'
import { addMonthsIso, formatDayMonth, formatIso, formatRange, localFact, plainMoney } from './portal-data'
import { FieldError, Helper, KeyCard, QuietAdvisory, ReadOnlyBanner, SourceInfo, usePortalTo } from './portal-ui'
import { usePermissions } from '@/hooks/usePermissions'

type PillarStatus = 'ok' | 'partial' | 'missing'

interface Pillar {
  id: string
  title: string
  status: PillarStatus
  summary: string
  detail: string
  action: 'consent' | 'upload' | null
  fact: Fact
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
      summary: `Dự kiến thu trong 26 tuần: ${plainMoney(inflow)}`,
      detail: !scopes.bank
        ? 'Bạn cần bật quyền xem sao kê tài khoản.'
        : statement
          ? 'Ngân hàng đã có sao kê 12 tháng.'
          : 'Đã xem giao dịch gần đây. Còn thiếu sao kê 12 tháng, bạn cần gửi.',
      action: !scopes.bank ? 'consent' : statement ? null : 'upload',
      fact: localFact(`F-${id}-HKD-BANK`, 'Dòng tiền vào dự kiến 26 tuần', inflow, 'VND', 'Tier A', 'Σ expected_weekly_inflow W1..W26'),
    },
    {
      id: 'pos',
      title: 'Bán hàng qua máy POS và hoá đơn điện tử',
      status: p2,
      summary: sme.einv === 1 ? 'Bạn có dùng hoá đơn điện tử' : 'Chưa thấy hoá đơn điện tử',
      detail: sme.einv !== 1 ? 'Dùng hoá đơn điện tử giúp chứng minh doanh thu bán hàng.' : scopes.inv ? 'Ngân hàng tự lấy được từ hoá đơn điện tử.' : 'Bạn cần bật quyền xem hoá đơn điện tử.',
      action: sme.einv === 1 && !scopes.inv ? 'consent' : null,
      fact: localFact(`F-${id}-HKD-POS`, 'Dùng hoá đơn điện tử / POS', sme.einv === 1 ? 'Có' : 'Chưa', 'text', 'Tier A'),
    },
    {
      id: 'tax',
      title: 'Thuế theo doanh thu thực tế',
      status: p3,
      summary: `Doanh thu 12 tháng: ${plainMoney(toVnd(sme.rev))}`,
      detail: tax ? 'Ngân hàng đã có tờ khai thuế 12 tháng.' : 'Còn thiếu tờ khai thuế 12 tháng gần nhất, bạn cần gửi.',
      action: tax ? null : 'upload',
      fact: localFact(`F-${id}-HKD-TAX`, 'Doanh thu 12 tháng gần nhất', toVnd(sme.rev), 'VND', tax ? 'Tier B' : 'Tier C'),
    },
    {
      id: 'cic',
      title: 'Thông tin tín dụng và tài sản của chủ hộ',
      status: p4,
      summary: sme.colv > 0 ? `Tài sản đảm bảo: ${plainMoney(toVnd(sme.colv))}` : 'Chưa khai tài sản đảm bảo',
      detail: !scopes.cic ? 'Bạn cần bật quyền xem thông tin tín dụng.' : sme.cic <= 2 && sme.odu === 0 ? 'Không có nợ quá hạn.' : 'RM sẽ trao đổi thêm với bạn về các khoản vay trước đây.',
      action: !scopes.cic ? 'consent' : null,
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
    toast.success('Đã gửi cho chuyên viên', 'Chuyên viên sẽ xem lại hồ sơ của bạn. Chưa phải cam kết vay.')
  }

  if (sent)
    return (
      <p className="flex items-start gap-2 text-base" role="status">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
        Cảm ơn bạn. Hồ sơ {businessName(profile.id)} đã được chuyển cho chuyên viên cùng 3 câu trả lời.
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
      <div className="space-y-2">
        <Label htmlFor={QUESTION_IDS.pos} className="text-base">
          1. Bạn có bán hàng qua máy POS hoặc xuất hoá đơn điện tử không?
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

      <div className="space-y-2">
        <Label htmlFor={QUESTION_IDS.date} className="text-base">
          2. {needsStatement ? 'Khi nào bạn có thể gửi sao kê tài khoản 12 tháng?' : 'Khi nào bạn có thể gặp chuyên viên để cập nhật hồ sơ?'}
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

      <div className="space-y-2">
        <Label htmlFor={QUESTION_IDS.rev} className="text-base">
          3. Mỗi tháng gần đây bạn bán được khoảng bao nhiêu tiền (đồng)?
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
        <p className="text-sm text-fg-muted">Nhập số gần đúng cũng được. Ví dụ: 50.000.000</p>
        <FieldError id="hkd-q-rev-error" message={errors.rev} />
      </div>

      <div className="space-y-2">
        <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={readOnly}>
          Gửi cho chuyên viên
        </Button>
        <Helper>Chỉ chuyên viên của bạn xem được. Chưa phải cam kết vay.</Helper>
      </div>
      </fieldset>
    </form>
  )
}

export function HkdPage({ profile, hkdId, onSelect }: { profile: PortalProfile; hkdId: string | null; onSelect: (id: string) => void }) {
  const to = usePortalTo()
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
        description="Hồ sơ đang chọn là doanh nghiệp. Hãy chọn hồ sơ hộ kinh doanh để xem trang này."
        actionLabel={hkdId ? 'Chọn hồ sơ hộ kinh doanh' : undefined}
        onAction={hkdId ? () => onSelect(hkdId) : undefined}
      />
    )
  }

  const { forecast } = analysis
  const missingStatement = !hasDoc(profile, DOC_STATEMENT)
  const missingTax = !hasDoc(profile, DOC_TAX)
  const okCount = pillars.filter((p) => p.status === 'ok').length
  const missing = pillars.filter((p) => p.status !== 'ok')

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

  const steps: Step[] = [{ key: 'today', date: ASOF, title: 'Hôm nay', body: `Bạn đã có ${okCount}/4 nhóm thông tin.` }]
  if (!scopes.bank || !scopes.inv || !scopes.cic)
    steps.push({ key: 'consent', date: addDays(ASOF, 1), title: 'Bật quyền chia sẻ dữ liệu', body: 'Để ngân hàng tự lấy sao kê, hoá đơn điện tử và thông tin tín dụng, bạn không cần gửi lại.' })
  if (missingStatement) steps.push({ key: 'statement', date: addDays(ASOF, 7), title: 'Gửi sao kê tài khoản 12 tháng', body: 'Tải lên ở mục Giấy tờ hoặc mang đến chuyên viên.' })
  if (missingTax) steps.push({ key: 'tax', date: addDays(ASOF, 14), title: 'Gửi tờ khai thuế 12 tháng gần nhất', body: 'Tờ khai thuế theo doanh thu thực tế giúp chứng minh thu nhập.' })
  if (Number.isFinite(minMonths) && profile.sme.mo < minMonths)
    steps.push({
      key: 'months',
      date: addMonthsIso(ASOF, Math.ceil(minMonths - profile.sme.mo)),
      title: 'Đủ thời gian kinh doanh tối thiểu',
      body: `Cần kinh doanh ít nhất ${minMonths} tháng. Hiện bạn đã kinh doanh ${Math.floor(profile.sme.mo)} tháng.`,
    })
  steps.push({ key: 'review', date: addDays(ASOF, 21), title: 'Chuyên viên xem lại hồ sơ', body: 'Khi đủ giấy tờ, chuyên viên sẽ tìm gói phù hợp với bạn.' })
  if (forecast.criticalDate)
    steps.push({
      key: 'critical',
      date: forecast.criticalDate,
      title: 'Ngày cần có tiền',
      body: `Bạn cần chuẩn bị khoảng ${plainMoney(forecast.nCeil)}.`,
      fact: analysis.facts.get(forecast.factIds.N) ?? localFact(forecast.factIds.N, 'Số tiền cần chuẩn bị', forecast.nCeil, 'VND', 'Tier A'),
    })
  const ordered = steps.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  const next = ordered.find((s) => s.key !== 'today' && s.key !== 'critical')

  const conclusion =
    missing.length === 0
      ? 'Hồ sơ của bạn đã đủ 4 nhóm thông tin. Chuyên viên sẽ xem và gửi gợi ý cho bạn.'
      : `Hồ sơ của bạn có ${okCount}/4 nhóm thông tin. Còn thiếu ${missing.length} nhóm${next ? `, hãy bổ sung trước ngày ${formatDayMonth(next.date)}` : ''}.`

  const shortWeek = forecast.firstNegWeek ?? forecast.minWeek

  return (
    <div className="space-y-6">
      <Card variant="deep" className="p-5 sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-accent-soft-fg">Tóm tắt cho bạn</p>
        <p className="mt-2 text-xl font-semibold leading-snug tracking-tight text-fg sm:text-2xl sm:leading-snug">{conclusion}</p>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KeyCard label="Thông tin đã có" value={`${okCount}/4`} sub="Nhóm thông tin ngân hàng cần để hiểu hộ của bạn." />
        <KeyCard
          label="Số tiền cần chuẩn bị"
          value={forecast.nCeil > 0 ? plainMoney(forecast.nCeil) : 'Chưa cần'}
          sub={forecast.nCeil > 0 ? `Dự kiến thiếu tiền tuần ${formatRange(weekStart(shortWeek), weekEnd(shortWeek))}.` : 'Tiền đủ dùng trong 26 tuần tới.'}
          fact={analysis.facts.get(forecast.factIds.N)}
          factId={forecast.factIds.N}
        />
        <KeyCard
          label="Bước tiếp theo"
          value={next ? formatDayMonth(next.date) : 'Đã xong'}
          sub={next ? next.title : 'Bạn không cần làm thêm gì.'}
        />
      </div>

      <section className="space-y-3" aria-labelledby="hkd-sources">
        <div className="space-y-1">
          <h2 id="hkd-sources" className="text-lg font-semibold tracking-tight">
            4 nhóm thông tin ngân hàng cần
          </h2>
          <p className="text-[15px] leading-relaxed text-fg-muted">Từ 01/01/2026, hộ kinh doanh đóng thuế theo doanh thu thực tế. Vì vậy ngân hàng xem 4 nhóm này để hiểu việc kinh doanh của bạn.</p>
        </div>
        <ul className="space-y-3">
          {pillars.map((p) => {
            const done = p.status === 'ok'
            return (
              <li key={p.id}>
                <Card className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-base font-semibold leading-snug">{p.title}</h3>
                    <Badge variant={done ? 'success' : 'warning'} className="shrink-0 text-sm">
                      {done ? <CheckCircle2 className="size-3.5" aria-hidden="true" /> : <CircleAlert className="size-3.5" aria-hidden="true" />}
                      {done ? 'Đã có' : 'Còn thiếu'}
                    </Badge>
                  </div>
                  <p className="mt-2 text-base font-medium tabular-nums">{p.summary}</p>
                  <div className="mt-1 flex items-start justify-between gap-2">
                    <p className="text-[15px] leading-relaxed text-fg-muted">{p.detail}</p>
                    <SourceInfo fact={p.fact} />
                  </div>
                  {p.action ? (
                    <Button asChild variant="outline" size="lg" className="mt-3 w-full sm:w-auto">
                      <Link to={to(p.action === 'consent' ? '/consent' : '/upload')}>{p.action === 'consent' ? 'Bật quyền chia sẻ' : 'Gửi giấy tờ'}</Link>
                    </Button>
                  ) : null}
                </Card>
              </li>
            )
          })}
        </ul>
      </section>

      <Card className="p-5 sm:p-6">
        <h2 className="text-lg font-semibold tracking-tight">3 câu hỏi ngắn</h2>
        <p className="mb-5 mt-1 text-[15px] leading-relaxed text-fg-muted">Trả lời để chuyên viên hiểu hộ của bạn nhanh hơn. Mất chưa đến 1 phút.</p>
        <QuestionForm profile={profile} needsStatement={missingStatement} />
      </Card>

      <section className="space-y-4" aria-labelledby="hkd-roadmap">
        <div className="space-y-1">
          <h2 id="hkd-roadmap" className="text-lg font-semibold tracking-tight">
            Các bước để đủ điều kiện
          </h2>
          <p className="text-[15px] leading-relaxed text-fg-muted">Ngày dự kiến, tính từ {formatIso(ASOF)}.</p>
        </div>
        <Card className="p-5 sm:p-6">
          <ol className="relative space-y-6 border-l-2 border-border-default pl-6">
            {ordered.map((s) => (
              <li key={s.key} className="relative">
                <span aria-hidden="true" className="absolute -left-[33px] top-1 size-4 rounded-full border-2 border-accent bg-surface-raised" />
                <p className="text-sm font-semibold tabular-nums text-accent">{formatIso(s.date)}</p>
                <div className="flex items-start gap-1">
                  <p className="text-base font-semibold leading-snug">{s.title}</p>
                  {s.fact ? <SourceInfo fact={s.fact} /> : null}
                </div>
                <p className="mt-0.5 text-[15px] leading-relaxed text-fg-muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </Card>

        {caseState === 'RELEASED' ? (
          <Card variant="sunken" className="space-y-2 p-5">
            <h3 className="text-base font-semibold">Gói tham khảo cho hộ kinh doanh</h3>
            {hkdProducts.length === 0 ? (
              <p className="text-[15px] leading-relaxed text-fg-muted">Hiện chưa có gói phù hợp. Hoàn thành các bước trên để chuyên viên xem lại.</p>
            ) : (
              <ul className="space-y-2">
                {hkdProducts.slice(0, 3).map((p) => (
                  <li key={p.productId} className="rounded-lg border border-border-subtle bg-surface-raised p-3 text-base">
                    {p.name}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ) : (
          <div className="space-y-2">
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" variant="outline" className="w-full sm:w-auto">
                <Link to={to('/upload')}>Gửi giấy tờ còn thiếu</Link>
              </Button>
              <Button asChild size="lg" variant="ghost" className="w-full sm:w-auto">
                <Link to={to('/consent')}>Xem quyền chia sẻ</Link>
              </Button>
            </div>
            <Helper>Chuyên viên sẽ gửi gợi ý gói phù hợp sau khi xem xong hồ sơ. Chưa phải cam kết vay.</Helper>
          </div>
        )}
      </section>

      <QuietAdvisory />
    </div>
  )
}
