import { useMemo, type ReactNode } from 'react'
import { NoBorrowWarning } from '@/features/advice/no-borrow-warning'
import { BlurFade } from '@/components/ui/magic'
import { AlertTriangle, CheckCircle2, Clock, Download, FileText, HelpCircle, Landmark } from 'lucide-react'
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, toast } from '@/components/ui'
import { businessToken, CIRCULAR39_PACK, CIRCULAR39_WATERMARK, nonCreditLevers, type Circular39Item } from '@/data/cases'
import { buildDraft } from '@/data/draft'
import { loanTerm } from '@/engine/loanTerm'
import { repaymentInflow } from '@/engine/repaymentInflow'
import { ADVISORY_NOTICE_TEXT } from '@/engine/wording'
import { useCase } from '@/features/case/case-context'
import { viDecimal } from '@/engine/text'
import { LATE_WEEKS, lateRisk, lateScenario } from '@/features/cash-history/late-scenario'
import { formatDate, formatPct, formatVnd } from '@/lib/format'
import { useAuditStore, newTraceId } from '@/store/auditStore'
import { isConsentActive, useConsentStore } from '@/store/consentStore'
import { WhyDisabled } from '@/features/case/why-disabled'
import { usePermissions } from '@/hooks/usePermissions'
import { clientRisks } from './client-risks'
import { vpbankLeverLines } from './vpbank-lever'
import { TurnaroundPanel } from './turnaround-panel'
import { Chip, derivedFact, Figure, planFact, renderWithChips, SectionTitle } from './decision-shared'

type ItemStatus = 'FETCHED' | 'PROVIDED' | 'PENDING' | 'UNVERIFIED'

function itemStatus(item: Circular39Item, side: 'bank' | 'customer', consentOk: boolean, uploaded: boolean): ItemStatus {
  if (side === 'bank') return consentOk ? 'FETCHED' : 'PENDING'
  if (item.tier === 'C') return 'UNVERIFIED'
  return uploaded ? 'PROVIDED' : 'PENDING'
}

const STATUS_META: Readonly<Record<ItemStatus, { text: string; Icon: typeof CheckCircle2; cls: string }>> = {
  FETCHED: { text: 'Đã lấy tự động', Icon: CheckCircle2, cls: 'text-success' },
  PROVIDED: { text: 'Đã nhận', Icon: CheckCircle2, cls: 'text-success' },
  PENDING: { text: 'Chờ cung cấp', Icon: Clock, cls: 'text-warning' },
  UNVERIFIED: { text: 'Chưa xác minh', Icon: HelpCircle, cls: 'text-warning' },
}

function download(filename: string, mime: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

const TIER_LABEL = { A: 'Ngân hàng có', B: 'Cần đối chiếu', C: 'Chưa chắc chắn' } as const

function Part({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <BlurFade delay={Math.min(n - 1, 7) * 0.04} className="h-full">
    <Card variant="raised" className="h-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <span className="flex size-6 items-center justify-center rounded-full bg-secondary text-xs text-secondary-fg">{n}</span>
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">{children}</CardContent>
    </Card>
    </BlurFade>
  )
}

export function RecommendTab() {
  const { analysis: a, caseId } = useCase()
  const consent = useConsentStore((s) => s.byCase[caseId])
  const consentOk = isConsentActive(consent)
  const draft = useMemo(() => buildDraft(a), [a])
  const f = a.forecast
  const locked = a.decision === 'DO_NOT_BORROW' || a.decision === 'NON_CREDIT'
  const creditPlans = a.headline?.components.filter((c) => a.products.find((p) => p.productId === c.productId)?.role === 'PRIMARY') ?? []
  const suppPlans = a.headline?.components.filter((c) => a.products.find((p) => p.productId === c.productId)?.role === 'SUPPLEMENTARY') ?? []
  const mainEval = creditPlans[0] ? a.products.find((p) => p.productId === creditPlans[0]?.productId) : undefined
  const repay = mainEval?.sizing?.datedRepayment ?? null
  const inflow = repaymentInflow(a)
  const levers = locked ? nonCreditLevers(a.sme) : []
  const risks: string[] = [
    ...(a.p08.triggered ? ['Lãi gộp thấp hơn chi phí, vay thêm không giải quyết được gốc vấn đề.'] : []),
    ...(f.negWeeks > 0 ? [`Thiếu tiền ${f.negWeeks} tuần trong 26 tuần tới.`] : []),
    ...a.ranking.flatMap((r) => (r.productId === mainEval?.productId ? r.stage1Notes : [])),
    ...(mainEval?.late ? ['Tiền vay về muộn hơn hạn trả.'] : []),
    ...(a.docs.missing.length > 0 ? [`Còn thiếu ${a.docs.missing.length} giấy tờ nên điểm giấy tờ thấp.`] : []),
  ]

  const clientLevel = useMemo(() => clientRisks(a), [a])
  const lateNeed = useMemo(() => lateRisk(a, lateScenario(a)), [a])

  const { permissions, config } = usePermissions()
  const buildPack = () => ({
    caseId,
    businessToken: businessToken(caseId),
    watermark: CIRCULAR39_WATERMARK,
    advisory: ADVISORY_NOTICE_TEXT,
    pillars: CIRCULAR39_PACK.map((p) => ({
      id: p.id,
      name: p.name,
      bankFetches: p.bankFetches.map((i) => ({ label: i.label, tier: i.tier, status: STATUS_META[itemStatus(i, 'bank', consentOk, a.deltas.uploadDocs)].text })),
      customerSupplies: p.customerSupplies.map((i) => ({ label: i.label, tier: i.tier, status: STATUS_META[itemStatus(i, 'customer', consentOk, a.deltas.uploadDocs)].text })),
    })),
  })

  const exportPack = (kind: 'json' | 'txt') => {
    if (!consentOk) {
      toast.error('Không thể xuất gói hồ sơ', 'Đồng ý dữ liệu đã bị thu hồi hoặc chưa hiệu lực.')
      return
    }
    const pack = buildPack()
    if (kind === 'json') download(`circular39-${caseId}.json`, 'application/json', JSON.stringify(pack, null, 2))
    else {
      const lines = [pack.watermark, pack.advisory, '']
      for (const p of pack.pillars) {
        lines.push(`Trụ cột ${p.id}: ${p.name}`)
        lines.push('  Ngân hàng lấy (Tier A):', ...p.bankFetches.map((i) => `    - [${i.tier}] ${i.label} (${i.status})`))
        lines.push('  Khách hàng cung cấp (Tier B/C):', ...p.customerSupplies.map((i) => `    - [${i.tier}] ${i.label} (${i.status})`), '')
      }
      download(`circular39-${caseId}.txt`, 'text/plain', lines.join('\n'))
    }
    useAuditStore.getState().append({
      actor: 'rm:RM_0412',
      actorKind: 'rm',
      action: 'PACK_EXPORTED',
      caseId,
      businessToken: businessToken(caseId),
      detail: `Xuất gói sơ bộ Thông tư 39 (${kind.toUpperCase()}) kèm watermark bản nháp`,
      traceId: newTraceId(),
      consentVersion: `consent-v${consent?.version ?? 0}`,
    })
    toast.success('Đã xuất gói sơ bộ Thông tư 39', `Tệp ${kind.toUpperCase()} đã tải xuống và ghi vào nhật ký (PACK_EXPORTED).`)
  }

  return (
    <div className="space-y-8 pt-6">

      <section aria-labelledby="draft-h" className="space-y-3">
        <SectionTitle hint={`${draft.factIds.length} con số, bấm ƒ để xem nguồn`}>
          <span id="draft-h">Bản tư vấn nháp</span>
        </SectionTitle>
        <Card variant="flat">
          <CardContent className="whitespace-pre-line pt-5 text-sm leading-relaxed">{renderWithChips(draft.text, a)}</CardContent>
        </Card>
      </section>

      <section aria-labelledby="nine-h" className="space-y-3">
        <SectionTitle hint="9 mục, từ tình hình đến bước tiếp theo">
          <span id="nine-h">Chi tiết tư vấn</span>
        </SectionTitle>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Part n={1} title="Tình hình">
            <p>{a.decisionReason}</p>
            <p>
              Số dư thấp nhất <Figure fact={a.facts.get(f.factIds.minB)}>{formatVnd(f.minB)}</Figure> ở tuần {f.minWeek}.
            </p>
          </Part>
          <Part n={2} title="Nhu cầu vốn">
            <p>
              Cần thêm <Figure fact={a.facts.get(f.factIds.N)}>{formatVnd(f.nCeil)}</Figure>, gồm thiếu thật{' '}
              <Figure fact={a.facts.get(f.factIds.F)}>{formatVnd(f.F)}</Figure> và mức tiền an toàn <Figure fact={a.facts.get(f.factIds.S)}>{formatVnd(f.S)}</Figure>.
            </p>
            <p>
              {f.criticalDate && f.slackDays !== null ? (
                <>
                  Hạn trả {formatDate(f.criticalDate)}, còn <Figure fact={a.facts.get(f.factIds.slack)}>{f.slackDays} ngày</Figure>.
                </>
              ) : (
                'Không có khoản lớn đến hạn trong 26 tuần.'
              )}
            </p>
          </Part>
          <Part n={3} title="Phương án đề xuất">
            {locked ? (
              <>
                {a.decision === 'DO_NOT_BORROW' ? <NoBorrowWarning analysis={a} /> : (
                  <p>
                    <Badge variant="info">Tư vấn không cần vay</Badge> Khách chưa cần vay. Xem những việc cùng khách làm ở phần Bước tiếp theo.
                  </p>
                )}
              </>
            ) : creditPlans.length > 0 ? (
              <>
                {creditPlans.map((c) => (
                  <p key={c.productId}>
                    <strong>{c.productId}</strong>: vay <Figure fact={a.facts.get(`F-${caseId}-HEAD-QNET`) ?? planFact(a, c.productId, 'Q')}>{formatVnd(c.q)}</Figure>, chi phí ước tính{' '}
                    <Figure fact={a.facts.get(`F-${caseId}-HEAD-COSTNET`) ?? planFact(a, c.productId, 'COST')}>{formatVnd(c.cost)}</Figure> ({formatPct(c.costPctOfQ, 2)} số vay).
                  </p>
                ))}
                {mainEval?.sizing ? <p>{loanTerm(mainEval.sizing, a.forecast).text}</p> : null}
                {a.headline ? (
                  <p>
                    Tổng cộng <Figure fact={a.facts.get(`F-${caseId}-HEAD-Q`)}>{formatVnd(a.headline.totalQ)}</Figure>, tổng chi phí{' '}
                    <Figure fact={a.facts.get(`F-${caseId}-HEAD-COST`)}>{formatVnd(a.headline.totalCost)}</Figure>.
                  </p>
                ) : null}
              </>
            ) : (
              <p>Chưa có phương án vay nào đủ điều kiện.</p>
            )}
          </Part>
          <Part n={4} title="Hạn mức nên dùng trước">
            {suppPlans.length > 0 ? (
              suppPlans.map((c) => (
                <p key={c.productId}>
                  <strong>{c.productId}</strong>: <Figure fact={planFact(a, c.productId, 'Q')}>{formatVnd(c.q)}</Figure>, chi phí <Figure fact={planFact(a, c.productId, 'COST')}>{formatVnd(c.cost)}</Figure>.
                </p>
              ))
            ) : (
              <p className="text-fg-muted">
                {a.sme.limf > 0
                  ? `Khách còn ${formatVnd(a.sme.limf * 1000)} hạn mức chưa dùng, nhưng ${locked ? 'lúc này không nên rút thêm' : 'phương án đề xuất đã đủ số vốn cần'}.`
                  : 'Khách không còn hạn mức nào để dùng.'}
              </p>
            )}
          </Part>
          <Part n={5} title="Nguồn và ngày trả nợ">
            {repay && mainEval?.sizing ? (
              <p>
                {repay.label}{' '}
                <Chip fact={derivedFact(caseId, `${mainEval.productId}-REPAYDATE`, repay.date, 'date', `${mainEval.productId}: ngày thu dự kiến`, 'Ngày đến hạn của chứng từ nguồn trả nợ')} />
              </p>
            ) : (
              inflow ? (
                <p>
                  {inflow.text} <Chip fact={a.facts.get(inflow.factId)} id={inflow.factId} />
                </p>
              ) : (
              <p>{mainEval?.sizing ? `${mainEval.sizing.sourceLabel}. Chưa có ngày thu cụ thể, RM cần xác nhận nguồn trả nợ có ngày.` : 'Chưa có, vì chưa có phương án vay.'}</p>
              )
            )}
          </Part>
          <Part n={6} title="Lựa chọn tại VPBank">
            {a.vpbankAlt?.plan ? (
              <div className="space-y-1">
              <p>
                <Landmark className="mr-1 inline size-4" aria-hidden="true" />
                <strong>{a.vpbankAlt.plan.productId}</strong>, thấp hơn{' '}
                <Figure fact={planFact(a, a.vpbankAlt.plan.productId, 'SCORE')}>{a.vpbankAlt.scoreDelta === null ? '—' : viDecimal(Math.abs(a.vpbankAlt.scoreDelta), 2)}</Figure> điểm so với hạng 1.
              </p>
              {vpbankLeverLines(a).map((line) => <p key={line} className="text-fg-muted">{line}</p>)}
              </div>
            ) : (
              <p className="text-fg-muted">{a.vpbankAlt?.blockedBy ? `Chưa khả dụng: ${a.vpbankAlt.blockedBy}.` : locked ? 'Không có, vì lúc này chưa nên vay.' : 'Không cần: khách chỉ chọn VPBank hoặc hạng 1 đã là VPBank.'}</p>
            )}
          </Part>
          <Part n={7} title="Rủi ro">
            {risks.length > 0 || clientLevel.length > 0 || lateNeed ? (
              <ul className="space-y-1">
                {lateNeed ? (
                  <li className="flex items-start gap-2" data-testid="late-risk">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
                    <span>
                      Nếu mọi khoản thu đều về chậm {LATE_WEEKS} tuần, số vốn cần tăng lên <Figure fact={lateNeed}>{formatVnd(Number(lateNeed.value), { compact: true })}</Figure>. Xác nhận ngày thu với bên mua trước khi gửi tư vấn.
                    </span>
                  </li>
                ) : null}
                {clientLevel.map((r) => (
                  <li key={r.id} className="flex items-start gap-2" data-testid={`risk-${r.id}`}>
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
                    <span>
                      {r.text} {r.fact ? <Chip fact={r.fact} /> : null}
                    </span>
                  </li>
                ))}
                {risks.map((r) => (
                  <li key={r} className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
                    {r}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-fg-muted">Không có điểm cần lưu ý ngoài các giả định chung của dự báo.</p>
            )}
          </Part>
          <Part n={8} title="Hồ sơ cần có">
            <p>
              Đã xác minh <Figure fact={a.facts.get(`F-${caseId}-E`)}>{a.docs.verified}/{a.docs.total}</Figure> giấy tờ.
            </p>
            {a.docs.missing.length > 0 ? (
              <ul className="list-inside list-disc">
                {a.docs.missing.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            ) : (
              <p className="text-fg-muted">Đã đủ giấy tờ chính.</p>
            )}
          </Part>
          <Part n={9} title="Bước tiếp theo">
            <ol className="list-inside list-decimal space-y-1">
              {locked ? levers.map((l) => <li key={l.id}>{l.title}: {l.description}</li>) : null}
              {!locked && a.docs.missing.length > 0 ? <li>Yêu cầu khách hàng bổ sung giấy tờ còn thiếu để tăng điểm giấy tờ.</li> : null}
              {!locked && creditPlans.length > 0 ? <li>RM đọc lại bản nháp và chốt trước khi gửi khách.</li> : null}
              {a.p08.triggered ? null : <li>Bộ phận tín dụng của VPBank xét duyệt độc lập sau khi nhận hồ sơ.</li>}
            </ol>
            <TurnaroundPanel analysis={a} />
          </Part>
        </div>
      </section>

      <section aria-labelledby="c39-h" className="space-y-3">
        <SectionTitle hint="Phần nào ngân hàng tự lấy, phần nào khách nộp">
          <span id="c39-h">Bộ hồ sơ vay theo Thông tư 39</span>
        </SectionTitle>
        <p className="rounded-md border border-dashed border-border-strong bg-surface-sunken px-3 py-2 text-center text-sm font-semibold text-fg-muted">{CIRCULAR39_WATERMARK}</p>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {CIRCULAR39_PACK.map((p) => (
            <Card key={p.id} variant="flat">
              <CardHeader>
                <CardTitle className="text-base">
                  {p.id}. {p.name}
                </CardTitle>
                <CardDescription>
                  Ngân hàng tự lấy {p.bankFetches.length} · Khách nộp {p.customerSupplies.length}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <PackList title="Ngân hàng tự lấy" items={p.bankFetches} side="bank" consentOk={consentOk} uploaded={a.deltas.uploadDocs} />
                <PackList title="Khách cần nộp" items={p.customerSupplies} side="customer" consentOk={consentOk} uploaded={a.deltas.uploadDocs} />
              </CardContent>
            </Card>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <WhyDisabled reason={permissions.canExportPack ? null : `${config?.shortLabel ?? 'Vai trò này'} không có quyền tải bộ hồ sơ.`}>
            <Button variant="accent" onClick={() => exportPack('json')} disabled={!consentOk || !permissions.canExportPack}>
              <Download aria-hidden="true" /> Tải bộ hồ sơ (JSON)
            </Button>
          </WhyDisabled>
          <WhyDisabled reason={permissions.canExportPack ? null : `${config?.shortLabel ?? 'Vai trò này'} không có quyền tải bộ hồ sơ.`}>
            <Button variant="outline" onClick={() => exportPack('txt')} disabled={!consentOk || !permissions.canExportPack}>
              <FileText aria-hidden="true" /> Tải bản chữ
            </Button>
          </WhyDisabled>
          {!consentOk ? <span className="text-xs text-danger">Đồng ý dữ liệu đã thu hồi: không thể xuất gói hồ sơ.</span> : null}
        </div>
      </section>
    </div>
  )
}

function PackList({ title, items, side, consentOk, uploaded }: { title: string; items: readonly Circular39Item[]; side: 'bank' | 'customer'; consentOk: boolean; uploaded: boolean }) {
  return (
    <div>
      <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-fg-muted">{title}</h4>
      <ul className="space-y-1.5">
        {items.map((i) => {
          const s = STATUS_META[itemStatus(i, side, consentOk, uploaded)]
          return (
            <li key={i.label} className="flex items-start gap-2">
              <s.Icon className={`mt-0.5 size-4 shrink-0 ${s.cls}`} aria-hidden="true" />
              <span>
                {i.label} <Badge variant={i.tier === 'A' ? 'tier-a' : i.tier === 'B' ? 'tier-b' : 'tier-c'}>{TIER_LABEL[i.tier]}</Badge>
                <span className="block text-xs text-fg-muted">
                  {s.text}
                  {i.note ? ` · ${i.note}` : ''}
                </span>
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
