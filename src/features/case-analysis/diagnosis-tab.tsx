import { useMemo, type ReactNode } from 'react'
import { AlertTriangle, ArrowRightLeft, Ban, CheckCircle2, Gauge, Layers, Lock, Send, Stethoscope } from 'lucide-react'
import { FactChip } from '@/components/shared'
import {
  Badge,
  Button,
  Card,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  toast,
} from '@/components/ui'
import { BorderBeam } from '@/components/ui/magic'
import { CASES, businessToken, isDemoCase, type ClarifyingQuestion } from '@/data/cases'
import { fmtDate } from '@/engine/dates'
import { factId } from '@/engine/facts'
import type { Fact, FactSource } from '@/engine/types'
import { pct, vndFull } from '@/engine/text'
import { toVnd } from '@/engine/units'
import { WhyDisabled } from '@/features/case/why-disabled'
import { usePermissions } from '@/hooks/usePermissions'
import { cn } from '@/lib/utils'
import { newTraceId, useAuditStore } from '@/store/auditStore'
import { CASE_STATE_LABELS, useCaseStore } from '@/store/caseStore'
import { DeadlineRing } from '@/components/viz/deadline-ring'
import { MateSuggestionsCard } from '@/features/advice/mate-suggestions-card'
import { MarginBars, NeedBridge, NeedVsOpex, ShortWeeks } from './diagnosis-visuals'
import { ConsentHalted, DECISION_LABEL, Money, SectionTitle, localFact, useAnalysisView } from './shared'

const COL_LABEL: Readonly<Record<string, string>> = {
  bat_dong_san: 'Bất động sản',
  may_moc: 'Máy móc thiết bị',
  kho_nong_san: 'Kho nông sản',
  dat_nong_nghiep: 'Đất nông nghiệp',
  hang_ton: 'Hàng tồn kho',
}

const TIER_VARIANT: Record<FactSource, 'tier-a' | 'tier-b' | 'tier-c'> = {
  'Tier A': 'tier-a',
  'Tier B': 'tier-b',
  'Tier C': 'tier-c',
}

/** Card with a light 3D tilt on hover/focus. Transform only; flat under reduced motion. */
function Tilt({ children, className, span }: { children: ReactNode; className?: string; span?: string }) {
  return (
    <div className={cn('[perspective:1100px]', span)}>
      <div
        className={cn(
          'relative h-full overflow-hidden rounded-xl border border-border-subtle bg-surface-raised p-5 shadow-md [transform-style:preserve-3d]',
          'transition-transform duration-200 ease-out hover:[transform:rotateX(2.5deg)_rotateY(-3deg)] focus-within:[transform:rotateX(2.5deg)_rotateY(-3deg)]',
          'motion-reduce:transition-none motion-reduce:hover:transform-none motion-reduce:focus-within:transform-none',
          className,
        )}
      >
        {children}
      </div>
    </div>
  )
}

function DepthLabel({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-fg-muted [transform:translateZ(18px)]">
      <span aria-hidden className="flex size-7 items-center justify-center rounded-full bg-secondary-soft text-secondary-soft-fg">
        {icon}
      </span>
      {children}
    </div>
  )
}

interface CapRow {
  key: string
  label: string
  note: string
  fact: Fact
  tier: FactSource
}

function ClarifyingQuestionsCard({ caseId, questions }: { caseId: string; questions: readonly ClarifyingQuestion[] }) {
  const { analysis } = useAnalysisView()
  const state = useCaseStore((s) => s.get(caseId).state)
  const transition = useCaseStore((s) => s.transition)
  const append = useAuditStore((s) => s.append)
  const { permissions, config } = usePermissions()
  const list = questions.slice(0, 3)
  const waiting = state === 'WAITING_FOR_CUSTOMER'
  const closed = state === 'RELEASED' || state === 'CLOSED' || state === 'REVOKED'

  const send = () => {
    try {
      transition(caseId, 'WAITING_FOR_CUSTOMER')
      append({
        actor: 'rm:RM_0412',
        actorKind: 'rm',
        action: 'QUESTIONS_SENT',
        caseId,
        businessToken: businessToken(caseId),
        detail: `RM gửi ${list.length} câu hỏi làm rõ (${list.map((q) => q.id).join(', ')}); hồ sơ chuyển sang chờ khách hàng`,
        traceId: newTraceId(),
        consentVersion: null,
      })
      toast.success('Đã gửi câu hỏi làm rõ', `${list.length} câu hỏi tới ${businessToken(caseId)}. Hồ sơ chuyển sang "${CASE_STATE_LABELS.WAITING_FOR_CUSTOMER}".`)
    } catch {
      toast.error('Không gửi được câu hỏi', 'Thử lại sau khi kiểm tra trạng thái hồ sơ.')
    }
  }

  return (
    <Card aria-labelledby="dx-questions" className="space-y-4 p-5">
      <SectionTitle
        id="dx-questions"
        aside={<Badge variant={waiting ? 'info' : 'neutral'}>{CASE_STATE_LABELS[state]}</Badge>}
      >
        Tối đa 3 câu hỏi làm rõ
      </SectionTitle>
      <p className="text-sm text-fg-muted">Mỗi câu hỏi chỉ giữ lại khi trả lời có thể đổi quyết định, làm N thay đổi từ 10% hoặc đổi phương án số 1. Nếu khách không trả lời, hệ thống dùng giá trị bảo thủ ghi bên dưới.</p>
      <ol className="space-y-3">
        {list.map((q, i) => (
          <li key={q.id} className="rounded-lg border border-border-subtle bg-surface p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">Câu {i + 1}</Badge>
              <span className="font-mono text-2xs text-fg-muted">{q.id}</span>
              <Badge variant="outline">{q.impact === 'DECISION' ? 'Đổi quyết định' : q.impact === 'N_GE_10PCT' ? 'N thay đổi ≥ 10%' : 'Đổi phương án #1'}</Badge>
            </div>
            <p className="mt-2 text-sm font-medium">{q.text}</p>
            <p className="mt-1 text-xs text-fg-muted">Vì sao hỏi: {q.why}</p>
            <p className="mt-1 text-xs text-fg-muted">Nếu không trả lời: {q.defaultIfNoReply}</p>
            {q.options ? <p className="mt-1 text-xs text-fg-muted">Lựa chọn: {q.options.join(' · ')}</p> : null}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {q.factIds.map((id) => (
                <FactChip key={id} fact={analysis.facts.get(id)} id={id} />
              ))}
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <WhyDisabled reason={permissions.canManageCases ? null : `${config?.shortLabel ?? 'Vai trò này'} chỉ xem hồ sơ, không có quyền gửi câu hỏi cho khách.`}>
          <Button onClick={send} disabled={waiting || closed || !permissions.canManageCases}>
            <Send aria-hidden /> {waiting ? 'Đã gửi, đang chờ khách hàng' : 'Gửi câu hỏi cho khách hàng'}
          </Button>
        </WhyDisabled>
        <span className="text-xs text-fg-muted">Gửi sẽ chuyển hồ sơ sang trạng thái "Chờ khách trả lời" và ghi vào nhật ký kiểm toán.</span>
      </div>
    </Card>
  )
}

function ArReconciliation({ caseId }: { caseId: string }) {
  const { analysis } = useAnalysisView()
  const ar = isDemoCase(caseId) ? CASES[caseId].arConflict : null
  if (!ar) return null
  const f = analysis.facts
  const rows: { label: string; fact: Fact | undefined; tier: FactSource; use: string }[] = [
    { label: 'Đã được bên mua xác nhận', fact: f.get(`F-${caseId}-CONF`), tier: 'Tier B', use: 'Dùng cho P-VPB-FACT và dự báo' },
    { label: 'Công nợ đang mở', fact: f.get(`F-${caseId}-AR-OPEN`), tier: 'Tier C', use: 'Không cộng vào dòng tiền vào' },
    { label: 'Công nợ bị gắn cờ', fact: f.get(`F-${caseId}-AR-FLAGGED`), tier: 'Tier C', use: 'Chỉ dùng cho What-If' },
    { label: 'Công nợ quá hạn', fact: f.get(`F-${caseId}-AR-OVERDUE`), tier: 'Tier C', use: 'Kích hoạt T06, không tính thu' },
  ]
  const items = ar.overdueItems.map((it) => localFact(caseId, it.invoiceId, it.amount, 'VND', `Hoá đơn quá hạn ${it.invoiceId}`, 'Tier C', 'Fact Store giữ nguyên giá trị gốc'))
  const confirmedShare = ar.open > 0 ? ar.confirmed / ar.open : 0
  return (
    <Card aria-labelledby="dx-ar" className="space-y-4 p-5">
      <SectionTitle id="dx-ar" aside={<Badge variant="warning"><ArrowRightLeft aria-hidden className="size-3" /> Xung đột công nợ</Badge>}>
        Đối soát công nợ (AR reconciliation)
      </SectionTitle>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nhóm</TableHead>
              <TableHead>Tier</TableHead>
              <TableHead className="text-right">Giá trị (VND)</TableHead>
              <TableHead>Cách dùng</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.label}>
                <TableCell className="font-medium">{r.label}</TableCell>
                <TableCell><Badge variant={TIER_VARIANT[r.tier]}>{r.tier}</Badge></TableCell>
                <TableCell numeric><Money fact={r.fact} /></TableCell>
                <TableCell className="text-fg-muted">{r.use}</TableCell>
              </TableRow>
            ))}
            {items.map((it) => (
              <TableRow key={it.id} className="bg-surface-sunken/60">
                <TableCell className="pl-6 text-fg-muted">↳ {it.label.replace('Hoá đơn quá hạn ', '')}</TableCell>
                <TableCell><Badge variant="tier-c">Tier C</Badge></TableCell>
                <TableCell numeric><Money fact={it} /></TableCell>
                <TableCell className="text-fg-muted">Quá hạn</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="text-sm text-fg-muted">
        Công nợ xác nhận chỉ bằng <span className="font-figure tabular-nums">{pct(confirmedShare)}</span> công nợ đang mở. {ar.lockRule}
      </p>
    </Card>
  )
}

function CapacityMap() {
  const { analysis, caseId, sme } = useAnalysisView()
  const d = analysis.deltas
  const rows = useMemo<CapRow[]>(() => {
    const r: CapRow[] = []
    const add = (key: string, label: string, note: string, value: number, tier: FactSource, formula: string) => {
      if (value > 0) r.push({ key, label, note, tier, fact: localFact(caseId, `CAP-${key}`, value, 'VND', label, tier, formula) })
    }
    add('LIMIT', 'Hạn mức trống hiện hữu', 'Chỉ phần chưa rút; phần đã rút nằm trong dư nợ', toVnd(sme.limf), 'Tier A', 'hạn mức - dư nợ đang dùng')
    if (sme.col !== 'khong' && sme.col !== 'hang_ton')
      add('COLL', `Tài sản bảo đảm: ${COL_LABEL[sme.col] ?? sme.col}`, 'Một lần duy nhất, không cộng cùng hàng tồn', toVnd(sme.colv), 'Tier A', 'giá trị thẩm định tài sản')
    add('AR', 'Công nợ được bên mua xác nhận', 'Không cộng công nợ đang mở lên dòng tiền vào', toVnd(sme.conf), 'Tier B', 'confirmed_ar_vnd')
    add('EXP', 'Chứng từ xuất khẩu hợp lệ', 'Nguồn riêng, không trùng công nợ trong nước', toVnd(sme.expv), 'Tier B', 'export_docs_value')
    add('MKT', 'Doanh thu sàn TMĐT chờ về', 'Chờ đối soát với sàn', toVnd(sme.san), 'Tier B', 'marketplace_pending')
    add(
      'ORD',
      'Chi phí thực hiện đơn hàng đã ký',
      sme.so ? `Chỉ phần chi phí phải ứng trước, không tính giá trị hợp đồng gộp ${vndFull(toVnd(sme.so.v))}` : 'Chưa có đơn hàng đã ký',
      toVnd(sme.ordc),
      d.ocrVerified ? 'Tier B' : 'Tier C',
      'order_execution_cost_vnd',
    )
    if (sme.col === 'hang_ton')
      add('STOCK', 'Hàng tồn kho', d.stockCertified ? 'Danh sách đã được RM chứng nhận' : 'Chưa có danh sách được chứng nhận: chỉ cho What-If và CONDITIONAL', toVnd(sme.colv), d.stockCertified ? 'Tier B' : 'Tier C', 'inventory_value')
    add('UNCONF', 'Công nợ chưa xác nhận', 'Loại khỏi năng lực chắc chắn đến khi được nâng Tier', toVnd(sme.uc.a), 'Tier C', 'unconfirmed_ar')
    return r
  }, [caseId, sme, d.ocrVerified, d.stockCertified])

  const tiers: FactSource[] = ['Tier A', 'Tier B', 'Tier C']
  const firmTotal = rows.filter((x) => x.tier !== 'Tier C').reduce((s, x) => s + Number(x.fact.value), 0)
  const firmFact = localFact(caseId, 'CAP-FIRM', firmTotal, 'VND', 'Tổng bằng chứng xác minh Tier A + B', 'Tier A', 'Σ các dòng Tier A và Tier B, mỗi khoản một lần')
  return (
    <Card aria-labelledby="dx-cap" className="space-y-4 p-5">
      <SectionTitle id="dx-cap" aside={<Badge variant="neutral"><Layers aria-hidden className="size-3" /> Không đếm trùng</Badge>}>
        Bản đồ năng lực theo Trust Tier
      </SectionTitle>
      {rows.length === 0 ? (
        <p className="text-sm text-fg-muted">Hồ sơ chưa có nguồn tài trợ được xác minh. Bổ sung hạn mức, công nợ xác nhận hoặc hợp đồng đã ký để mở rộng năng lực.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {tiers.map((t) => {
            const list = rows.filter((x) => x.tier === t)
            return (
              <section key={t} aria-label={t} className="space-y-2 rounded-lg border border-border-subtle bg-surface p-3">
                <div className="flex items-center justify-between">
                  <Badge variant={TIER_VARIANT[t]}>{t}</Badge>
                  <span className="text-2xs text-fg-muted">{t === 'Tier C' ? 'Chưa tính vào năng lực chắc chắn' : t === 'Tier B' ? 'Cần OCR + RM xác nhận' : 'Số liệu ngân hàng'}</span>
                </div>
                {list.length === 0 ? (
                  <p className="text-xs text-fg-muted">Không có khoản nào ở tier này.</p>
                ) : (
                  <ul className="space-y-2">
                    {list.map((x) => (
                      <li key={x.key} className="space-y-0.5 text-sm">
                        <p className="font-medium">{x.label}</p>
                        <Money fact={x.fact} className={cn('text-sm', t === 'Tier C' && 'text-fg-muted')} />
                        <p className="text-xs text-fg-muted">{x.note}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )
          })}
        </div>
      )}
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">Tổng bằng chứng xác minh (Tier A + B):</span>
        <Money fact={firmFact} />
      </p>
    </Card>
  )
}

function HygieneLocks({ caseId }: { caseId: string }) {
  const locks = [
    { id: 'H-OWN', title: 'Rút vốn chủ sở hữu bị loại', body: 'Tiền chủ rút ra không tính là tiền vào từ kinh doanh, tránh làm đẹp số dư.' },
    { id: 'H-USD', title: 'Tách USD khỏi số dư VND', body: 'Giao dịch ngoại tệ được tách riêng; số dư chỉ tính bằng VND để không lẫn tỷ giá.' },
    { id: 'H-AR', title: 'Không đếm trùng công nợ', body: 'Công nợ mở không được cộng lên expected_weekly_inflow_vnd; bao thanh toán chuyển hướng dòng thu, đơn hàng chỉ tài trợ chi phí thực hiện.' },
  ]
  return (
    <Card aria-labelledby="dx-locks" className="space-y-3 p-5">
      <SectionTitle id="dx-locks">Khoá vệ sinh dữ liệu</SectionTitle>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {locks.map((l) => (
          <li key={l.id} className="flex gap-3 rounded-lg border border-border-subtle bg-surface p-3">
            <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
            <div className="space-y-1">
              <p className="text-sm font-semibold">
                {l.title} <Badge variant="success" className="ml-1">Đang áp dụng</Badge>
              </p>
              <p className="text-xs text-fg-muted">{l.body}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-fg-muted">Nội dung trong tài liệu OCR của {businessToken(caseId)} chạy ở vùng cách ly (untrusted_document_content) và không được thực thi như chỉ dẫn.</p>
    </Card>
  )
}

function P08Panel() {
  const { analysis, caseId } = useAnalysisView()
  const p = analysis.p08
  const f = analysis.forecast
  const cond1 = p.marginGap < -0.005
  const cond2 = f.N > p.opexMonthly
  return (
    <Card
      aria-labelledby="dx-p08"
      className={cn('relative space-y-3 overflow-hidden p-5', p.triggered && 'border-warning-line bg-warning-soft/40')}
    >
      <SectionTitle
        id="dx-p08"
        aside={
          p.triggered ? (
            <Badge variant="danger"><Ban aria-hidden className="size-3" /> Chưa nên vay lúc này</Badge>
          ) : (
            <Badge variant="success"><CheckCircle2 aria-hidden className="size-3" /> Vay được nếu cần</Badge>
          )
        }
      >
        Vay thêm có thật sự giúp khách?
      </SectionTitle>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-3 rounded-lg border border-border-subtle bg-surface-raised p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-semibold">Bán hàng có đủ bù chi phí?</p>
            <Badge variant={cond1 ? 'danger' : 'success'}>{cond1 ? 'Chưa đủ' : 'Đủ'}</Badge>
          </div>
          <MarginBars analysis={analysis} fact={analysis.facts.get(p.factId)} />
        </div>
        <div className="space-y-3 rounded-lg border border-border-subtle bg-surface-raised p-4">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-semibold">Khoản cần vay có lớn hơn 1 tháng chi phí?</p>
            <Badge variant={cond2 ? 'danger' : 'success'}>{cond2 ? 'Lớn hơn' : 'Không'}</Badge>
          </div>
          <NeedVsOpex need={f.N} opexMonthly={p.opexMonthly} needFact={analysis.facts.get(f.factIds.N)} />
        </div>
      </div>
      <p className="text-sm">
        {p.triggered
          ? 'Cả hai câu đều chưa ổn, nên CapMate không gợi ý vay, kể cả khi khách có tài sản bảo đảm. Hãy dùng các gợi ý cải thiện lãi ở trên.'
          : 'CapMate chỉ ngừng gợi ý vay khi cả hai câu đều chưa ổn. Khách này vẫn có thể cân nhắc các phương án vay phù hợp.'}{' '}
        <FactChip fact={analysis.facts.get(factId(caseId, 'P08', 'LOCK'))} />
      </p>
      {p.structuralAudit ? (
        <p className="flex items-start gap-2 text-sm text-warning">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
          P09: từ 20 tuần âm và B(26) &lt; 0, cần kiểm tra cấu trúc lỗ. <FactChip fact={analysis.facts.get(factId(caseId, 'P09'))} />
        </p>
      ) : null}
    </Card>
  )
}

export function DiagnosisTab() {
  const { analysis, caseId, consentActive } = useAnalysisView()
  const f = analysis.forecast
  const facts = analysis.facts
  const demo = isDemoCase(caseId) ? CASES[caseId] : null

  if (!consentActive) return <ConsentHalted caseId={caseId} />

  const gap = analysis.p08.marginGap
  const structural = analysis.p08.triggered || analysis.p08.structuralAudit

  return (
    <div className="space-y-6 pt-4">

      <section aria-label="Hiểu tình hình" className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <Tilt span="lg:col-span-3">
          <DepthLabel icon={<Gauge className="size-4" />}>1 · Cần bao nhiêu, lấy từ đâu</DepthLabel>
          <NeedBridge analysis={analysis} />
        </Tilt>

        <Tilt span="lg:col-span-2">
          <DepthLabel icon={<Stethoscope className="size-4" />}>2 · Vì sao tiền căng</DepthLabel>
          <div className="flex flex-wrap items-center gap-2">
            {structural ? <Badge variant="warning">Chi phí cao hơn lãi</Badge> : f.N > 0 ? <Badge variant="info">Lệch thời điểm thu chi</Badge> : <Badge variant="success">Ổn định</Badge>}
          </div>
          <p className="mt-2 text-sm">
            {analysis.p08.triggered
              ? 'Bán hàng chưa đủ bù chi phí nên tiền hụt dần. Lúc này giúp khách tăng lãi sẽ có ích hơn là vay thêm.'
              : gap < -0.005
                ? 'Chi phí đang nhỉnh hơn lãi gộp. Cần theo dõi biên lãi trước khi tính tới vay.'
                : f.N > 0
                  ? 'Kinh doanh vẫn có lãi, nhưng tiền phải chi trước khi khách trả. Thiếu tiền dồn vào vài tuần.'
                  : 'Tiền luôn trên mức an toàn, không có nguyên nhân thiếu hụt cần xử lý.'}
          </p>
          <div className="mt-4">
            <p className="mb-2 text-xs font-medium text-fg-muted">Tuần thiếu tiền</p>
            <ShortWeeks analysis={analysis} />
          </div>
        </Tilt>

        <Tilt span="lg:col-span-5">
          <BorderBeam size={120} duration={10} />
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <DepthLabel icon={<ArrowRightLeft className="size-4" />}>3 · Hướng xử lý</DepthLabel>
              <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">
                {DECISION_LABEL[analysis.decision]} <FactChip fact={facts.get(factId(caseId, 'DECISION'))} />
              </p>
              <p className="mt-1 max-w-3xl text-sm text-fg-muted">
                {analysis.p08.triggered
                  ? 'Chi phí đang cao hơn lãi gộp, vay thêm chưa giải quyết được gốc. Cùng khách cải thiện giá bán, chi phí và thu nợ trước, rồi hẹn xem lại.'
                  : analysis.decisionReason}
              </p>
            </div>
            {f.criticalDate && f.slackDays !== null ? (
              <div className="flex shrink-0 items-center gap-3 rounded-lg bg-surface-sunken px-4 py-3">
                <DeadlineRing days={f.slackDays} size={56} />
                <div className="text-sm">
                  <p className="text-fg-muted">Hạn trả gần nhất</p>
                  <p className="font-mono font-semibold tabular-nums">{fmtDate(f.criticalDate)}</p>
                </div>
              </div>
            ) : null}
          </div>
        </Tilt>
      </section>

      <MateSuggestionsCard analysis={analysis} />

      <P08Panel />
      <CapacityMap />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <HygieneLocks caseId={caseId} />
        {demo?.arConflict ? <ArReconciliation caseId={caseId} /> : null}
      </div>
      {demo && demo.questions.length > 0 ? <ClarifyingQuestionsCard caseId={caseId} questions={demo.questions} /> : null}
    </div>
  )
}
