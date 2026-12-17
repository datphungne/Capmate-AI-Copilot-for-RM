import { useMemo, useState } from 'react'
import { NoBorrowWarning } from '@/features/advice/no-borrow-warning'
import { useSearchParams } from 'react-router'
import { ArrowRightLeft, Filter, Lock, Timer } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui'
import { nonCreditLevers, SME0001_URGENT_ORDER } from '@/data/cases'
import { rankingTable, urgentCounterfactual, type CaseAnalysis } from '@/engine/analyze'
import { RULE_IDS, RULE_TITLES } from '@/engine/rules'
import { REGIMES } from '@/engine/scoring'
import type { ProductEvaluation, RuleResult } from '@/engine/types'
import { useCase } from '@/features/case/case-context'
import { formatPct, formatVnd } from '@/lib/format'
import { Chip, derivedFact, Figure, planFact, RuleStateLabel, SectionTitle, Stage1Badge } from './decision-shared'

const KEYS = ['C', 'T', 'R', 'E'] as const

function pct1(r: number): string {
  return formatPct(r, 1)
}

export function EvaluateTab() {
  const { analysis, sme, portfolio, caseId } = useCase()
  const [counterfactual, setCounterfactual] = useState(false)
  const [, setParams] = useSearchParams()
  const [selected, setSelected] = useState<{ product: ProductEvaluation; rule: RuleResult } | null>(null)

  const locked = analysis.decision === 'DO_NOT_BORROW' || analysis.decision === 'NON_CREDIT'
  const rows = useMemo(() => rankingTable(analysis), [analysis])
  const urgent = useMemo(() => (counterfactual && !locked ? urgentCounterfactual(sme) : null), [counterfactual, locked, sme])

  const inScopeProducts = analysis.products.filter((p) => p.inScope)
  const hidden = analysis.products.length - inScopeProducts.length
  const marketCount = portfolio.prods.filter((p) => p.scope === 'thi_truong').length
  const vpbankCount = portfolio.prods.filter((p) => p.isVpbank).length
  const byId = new Map(analysis.products.map((p) => [p.productId, p]))

  return (
    <div className="space-y-8 pt-6">
      <section aria-labelledby="scope-h" className="space-y-3">
        <SectionTitle hint="Market và VPBank không trộn sản phẩm">
          <span id="scope-h">Phạm vi tư vấn</span>
        </SectionTitle>
        <Card variant="flat">
          <CardContent className="flex flex-wrap items-center gap-3 pt-5 text-sm">
            <Filter className="size-4 text-fg-muted" aria-hidden="true" />
            <Badge variant={sme.sc === 'm' ? 'secondary' : 'outline'}>Market: {marketCount} sản phẩm</Badge>
            <Badge variant={sme.sc === 'v' ? 'secondary' : 'outline'}>VPBank-only: {vpbankCount} sản phẩm</Badge>
            <span className="text-fg-muted">
              Hồ sơ này ở chế độ <strong className="text-fg">{sme.sc === 'v' ? 'VPBank-only' : 'Market'}</strong>: hiển thị{' '}
              <strong className="text-fg">{inScopeProducts.length}</strong> sản phẩm, ẩn <strong className="text-fg">{hidden}</strong> sản phẩm ngoài phạm vi.
            </span>
          </CardContent>
        </Card>
      </section>

      <RegimeCard analysis={analysis} />

      {locked ? (
        <LockedPanel analysis={analysis} />
      ) : (
        <>
          <section aria-labelledby="rank-h" className="space-y-3">
            <SectionTitle hint="8 tiêu chí Stage 1 + điểm Stage 2 (C/T/R/E)">
              <span id="rank-h">Bảng xếp hạng phương án</span>
            </SectionTitle>
            {rows.length === 0 ? (
              <EmptyState
                title="Chưa có phương án nào vượt Phụ lục A"
                description={analysis.decisionReason}
                actionLabel="Mở What-If để thử giả định"
                onAction={() => setParams((p) => { p.set('tab', 'what-if'); return p }, { replace: true })}
              />
            ) : (
              <Card variant="raised">
                <Table>
                  <caption className="sr-only">Xếp hạng phương án theo điểm Stage 2</caption>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Hạng</TableHead>
                      <TableHead>Phương án</TableHead>
                      <TableHead className="text-right">Số rút q</TableHead>
                      <TableHead className="text-right">% N</TableHead>
                      <TableHead className="text-right">Lãi + phí</TableHead>
                      <TableHead className="text-right">Giải ngân</TableHead>
                      <TableHead className="text-right">Chi phí chỉ báo</TableHead>
                      <TableHead>Stage 1</TableHead>
                      <TableHead className="text-right">Điểm</TableHead>
                      <TableHead className="text-right">C / T / R / E</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r) => {
                      const ev = byId.get(r.productId)
                      const supp = r.role === 'SUPPLEMENTARY'
                      return (
                        <TableRow key={r.productId} className={supp ? 'bg-surface-sunken/50' : undefined}>
                          <TableCell>
                            {supp ? <Badge variant="neutral">Supp.</Badge> : <Badge variant={r.rank === 1 ? 'accent' : 'outline'}>#{r.rank}</Badge>}
                          </TableCell>
                          <TableCell>
                            <div className="font-semibold">{r.productId}</div>
                            <div className="text-xs text-fg-muted">
                              {ev?.lender}
                              {ev?.isVpbank ? ' · VPBank' : ''}
                              {supp ? ' · Hạn mức/giải ngân bổ sung (P-EXIST, giới hạn)' : ''}
                            </div>
                            {r.late ? (
                              <Badge variant="danger" className="mt-1">
                                <Timer className="size-3" aria-hidden="true" /> Muộn hơn hạn thanh toán (P06)
                              </Badge>
                            ) : null}
                          </TableCell>
                          <TableCell numeric>
                            <Figure fact={planFact(analysis, r.productId, 'Q')}>{formatVnd(r.q)}</Figure>
                          </TableCell>
                          <TableCell numeric>
                            <Figure fact={planFact(analysis, r.productId, 'COVER')}>{pct1(r.coverPct)}</Figure>
                          </TableCell>
                          <TableCell numeric>
                            <Figure fact={planFact(analysis, r.productId, 'RATE')}>{pct1(r.ratePct)}</Figure>
                            <span className="ml-1 text-xs text-fg-muted">+ phí {formatPct(r.feePct, 2)}</span>
                          </TableCell>
                          <TableCell numeric>
                            <Figure
                              fact={derivedFact(caseId, `${r.productId}-DISB`, r.disbursementDays, 'days', `${r.productId}: số ngày giải ngân`, 'Tham số danh mục sản phẩm')}
                            >
                              {r.disbursementDays} ngày
                            </Figure>
                          </TableCell>
                          <TableCell numeric>
                            <Figure fact={planFact(analysis, r.productId, 'COST')}>{formatVnd(r.cost)}</Figure>
                            <div className="text-xs text-fg-muted">{formatPct(r.costPctOfQ, 2)} của q</div>
                          </TableCell>
                          <TableCell>
                            <Stage1Badge state={r.stage1} />
                          </TableCell>
                          <TableCell numeric>
                            <Figure fact={planFact(analysis, r.productId, 'SCORE')}>{r.score.toFixed(2)}</Figure>
                          </TableCell>
                          <TableCell numeric>
                            {ev?.score ? (
                              <span className="inline-flex flex-wrap justify-end gap-x-2 text-xs">
                                {KEYS.map((k) => {
                                  const v = ev.score?.[k] ?? 0
                                  return (
                                    <span key={k} className="inline-flex items-center gap-0.5">
                                      <span className="text-fg-muted">{k}</span>
                                      <span className="font-figure">{v.toFixed(2)}</span>
                                      <Chip
                                        fact={derivedFact(caseId, `${r.productId}-${k}`, v, 'score', `${r.productId}: thành phần ${k}`, 'Thành phần Stage 2 trong [0,1]')}
                                      />
                                    </span>
                                  )
                                })}
                              </span>
                            ) : (
                              '—'
                            )}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </Card>
            )}
            {rows.some((r) => r.role === 'SUPPLEMENTARY') ? (
              <p className="text-xs text-fg-muted">
                Dòng Supp. (P-EXIST và các nguồn bổ sung) là khoản rút bổ sung giới hạn theo hạn mức hiện hữu, không tham gia xếp hạng chính.
              </p>
            ) : null}
            {analysis.ranking.some((r) => r.stage1Notes.length > 0) ? (
              <ul className="space-y-1 text-xs text-fg-muted">
                {analysis.ranking
                  .filter((r) => r.stage1Notes.length > 0)
                  .map((r) => (
                    <li key={r.productId}>
                      <strong className="text-fg">{r.productId}:</strong> {r.stage1Notes.join('; ')}.
                    </li>
                  ))}
              </ul>
            ) : null}
          </section>

          <VpbankAltCard analysis={analysis} />

          <section aria-labelledby="cf-h" className="space-y-3">
            <SectionTitle hint="Dời ngày thanh toán quan trọng sớm 10 ngày (regime Urgent)">
              <span id="cf-h">So sánh kịch bản Urgent</span>
            </SectionTitle>
            <Card variant="flat">
              <CardContent className="space-y-4 pt-5">
                <div className="flex items-center gap-3">
                  <Switch id="cf-toggle" checked={counterfactual} onCheckedChange={setCounterfactual} aria-label="So sánh với kịch bản Urgent 10 ngày" />
                  <label htmlFor="cf-toggle" className="text-sm font-medium">
                    So sánh với kịch bản Urgent 10 ngày
                  </label>
                </div>
                {urgent ? <CounterfactualTable base={analysis} urgent={urgent} /> : <p className="text-sm text-fg-muted">Bật công tắc để xem thứ hạng thay đổi khi hạn thanh toán gần hơn 10 ngày.</p>}
                {urgent && caseId === 'SME0001' ? (
                  <p className="text-xs text-fg-muted">Thứ tự tham chiếu: {SME0001_URGENT_ORDER.join(' → ')}.</p>
                ) : null}
              </CardContent>
            </Card>
          </section>
        </>
      )}

      <section aria-labelledby="mx-h" className="space-y-3">
        <SectionTitle hint="Chọn ô FAIL hoặc UNKNOWN để xem lý do và cách khắc phục">
          <span id="mx-h">Ma trận Phụ lục A (A01-A10)</span>
        </SectionTitle>
        <Card variant="raised">
          <Table>
            <caption className="sr-only">Kết quả quy tắc Phụ lục A theo sản phẩm</caption>
            <TableHeader>
              <TableRow>
                <TableHead>Sản phẩm</TableHead>
                {RULE_IDS.map((id) => (
                  <TableHead key={id} title={RULE_TITLES[id]} className="text-center">
                    {id}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {inScopeProducts.map((p) => (
                <TableRow key={p.productId}>
                  <TableCell className="whitespace-nowrap font-semibold">{p.productId}</TableCell>
                  {RULE_IDS.map((id) => {
                    const rule = p.rules.find((r) => r.rule === id)
                    if (!rule) return <TableCell key={id} className="text-center">—</TableCell>
                    const clickable = rule.state === 'FAIL' || rule.state === 'UNKNOWN'
                    return (
                      <TableCell key={id} className="text-center">
                        {clickable ? (
                          <button
                            type="button"
                            onClick={() => setSelected({ product: p, rule })}
                            aria-label={`${p.productId} ${id} ${rule.state}: xem lý do`}
                            className="rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
                          >
                            <RuleStateLabel state={rule.state} />
                          </button>
                        ) : (
                          <RuleStateLabel state={rule.state} />
                        )}
                      </TableCell>
                    )
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
        <p className="text-xs text-fg-muted">{hidden} sản phẩm ngoài phạm vi không hiển thị trong ma trận.</p>
      </section>

      <Dialog open={selected !== null} onOpenChange={(o) => { if (!o) setSelected(null) }}>
        <DialogContent>
          {selected ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  {selected.product.productId} · {selected.rule.rule}
                </DialogTitle>
                <DialogDescription>{RULE_TITLES[selected.rule.rule]}</DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-sm">
                <RuleStateLabel state={selected.rule.state} />
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-fg-muted">{selected.rule.state === 'FAIL' ? 'Lý do bị chặn' : 'Lý do chưa xác minh'}</h4>
                  <p>{selected.rule.reason}</p>
                </div>
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-fg-muted">Cách khắc phục</h4>
                  <p>{selected.rule.remediation ?? 'Không có hướng khắc phục trong phạm vi tư vấn hiện tại.'}</p>
                </div>
                <p className="flex items-center gap-1 text-xs text-fg-muted">
                  Nguồn: <Chip fact={analysis.facts.get(selected.rule.factId)} id={selected.rule.factId} />
                </p>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setSelected(null)}>
                  Đóng
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function RegimeCard({ analysis }: { analysis: CaseAnalysis }) {
  const f = analysis.forecast
  return (
    <section aria-labelledby="reg-h" className="space-y-3">
      <SectionTitle hint="Trọng số thích ứng theo tình huống">
        <span id="reg-h">Chế độ trọng số đang áp dụng</span>
      </SectionTitle>
      <Card variant="raised">
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            {analysis.regime.labelVi} <span className="text-fg-muted">({analysis.regime.label})</span>
            <Chip fact={analysis.facts.get(`F-${analysis.caseId}-REGIME`)} />
            {analysis.simulated ? <Badge variant="info">Mô phỏng What-If</Badge> : null}
          </CardTitle>
          <CardDescription>
            Lý do kích hoạt: {analysis.regime.trigger}. Slack hiện tại:{' '}
            {f.slackDays === null ? 'không có hạn thanh toán quan trọng' : <Figure fact={analysis.facts.get(f.factIds.slack)}>{f.slackDays} ngày</Figure>}; thiếu{' '}
            {analysis.docs.missing.length} giấy tờ.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {KEYS.map((k) => (
              <div key={k} className="rounded-lg bg-surface-sunken p-3">
                <dt className="text-xs text-fg-muted">w_{k}</dt>
                <dd className="font-figure text-xl">
                  <Figure fact={analysis.facts.get(`F-${analysis.caseId}-W-${k}`)}>{formatPct(analysis.weights[k], 0)}</Figure>
                </dd>
              </div>
            ))}
          </dl>
          <ul className="grid gap-2 text-xs sm:grid-cols-3">
            {(Object.keys(REGIMES) as (keyof typeof REGIMES)[]).map((id) => {
              const r = REGIMES[id]
              const active = id === analysis.regime.id
              return (
                <li key={id} className={`rounded-md border p-2 ${active ? 'border-accent bg-accent-soft text-accent-soft-fg' : 'border-border-subtle text-fg-muted'}`}>
                  <strong>{r.labelVi}</strong>
                  {active ? ' (đang dùng)' : ''}: C {formatPct(r.weights.C, 0)} · T {formatPct(r.weights.T, 0)} · R {formatPct(r.weights.R, 0)} · E {formatPct(r.weights.E, 0)}
                </li>
              )
            })}
          </ul>
        </CardContent>
      </Card>
    </section>
  )
}

function VpbankAltCard({ analysis }: { analysis: CaseAnalysis }) {
  const alt = analysis.vpbankAlt
  if (!alt) return null
  const plan = alt.plan
  const top = analysis.ranking[0]
  return (
    <section aria-labelledby="alt-h" className="space-y-3">
      <SectionTitle>
        <span id="alt-h">Phương án thay thế VPBank</span>
      </SectionTitle>
      <Card variant="raised">
        <CardContent className="space-y-2 pt-5 text-sm">
          {plan ? (
            <>
              <p>
                <strong>{plan.productId}</strong> (hạng #{plan.rank}) so với <strong>{top?.productId}</strong> (hạng #1): chênh điểm{' '}
                <Figure fact={planFact(analysis, plan.productId, 'SCORE')}>{alt.scoreDelta === null ? '—' : alt.scoreDelta.toFixed(2)}</Figure> điểm
                {plan.sizing ? (
                  <>
                    , rút <Figure fact={planFact(analysis, plan.productId, 'Q')}>{formatVnd(plan.sizing.q)}</Figure>, chi phí{' '}
                    <Figure fact={planFact(analysis, plan.productId, 'COST')}>{formatVnd(plan.sizing.cost)}</Figure>
                  </>
                ) : null}
                .
              </p>
              {plan.stage1Notes.length > 0 ? (
                <p className="text-fg-muted">
                  <strong className="text-fg">Lộ trình mở khoá:</strong> {plan.stage1Notes.join('; ')}. Bổ sung bằng chứng tương ứng trong tab What-If để nâng trạng thái Stage 1.
                </p>
              ) : (
                <p className="text-fg-muted">Phương án VPBank đã Complete, không cần mở khoá thêm.</p>
              )}
            </>
          ) : (
            <p>
              Chưa có phương án VPBank khả dụng. {alt.blockedBy ? <>Bị chặn bởi {alt.blockedBy}. </> : null}
              Mở khoá bằng cách xử lý điều kiện bị chặn trong ma trận Phụ lục A bên dưới.
            </p>
          )}
        </CardContent>
      </Card>
    </section>
  )
}

function CounterfactualTable({ base, urgent }: { base: CaseAnalysis; urgent: CaseAnalysis }) {
  const ids = Array.from(new Set([...base.ranking, ...urgent.ranking].map((e) => e.productId)))
  const bt = base.ranking[0]
  const ut = urgent.ranking[0]
  const flipped = bt && ut && bt.productId !== ut.productId
  return (
    <div className="space-y-3">
      <p role="status" className="flex items-start gap-2 text-sm">
        <ArrowRightLeft className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        {flipped ? (
          <span>
            Thứ hạng đảo: <strong>{bt.productId}</strong> (#1 hiện tại) xuống, <strong>{ut.productId}</strong> lên #1 trong kịch bản Urgent (regime {urgent.regime.labelVi}).
          </span>
        ) : (
          <span>Không đổi vị trí #1 trong kịch bản Urgent (regime {urgent.regime.labelVi}).</span>
        )}
      </p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Phương án</TableHead>
            <TableHead className="text-right">Hạng hiện tại</TableHead>
            <TableHead className="text-right">Điểm hiện tại</TableHead>
            <TableHead className="text-right">Hạng Urgent</TableHead>
            <TableHead className="text-right">Điểm Urgent</TableHead>
            <TableHead>Ghi chú</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {ids.map((id) => {
            const b = base.ranking.find((e) => e.productId === id)
            const u = urgent.ranking.find((e) => e.productId === id)
            return (
              <TableRow key={id}>
                <TableCell className="font-semibold">{id}</TableCell>
                <TableCell numeric>{b?.rank ? `#${b.rank}` : '—'}</TableCell>
                <TableCell numeric>
                  {b?.score ? <Figure fact={planFact(base, id, 'SCORE')}>{b.score.score.toFixed(2)}</Figure> : '—'}
                </TableCell>
                <TableCell numeric>{u?.rank ? `#${u.rank}` : '—'}</TableCell>
                <TableCell numeric>
                  {u?.score ? <Figure fact={planFact(urgent, id, 'SCORE')}>{u.score.score.toFixed(2)}</Figure> : '—'}
                </TableCell>
                <TableCell>
                  {u?.late ? (
                    <Badge variant="danger">
                      <Timer className="size-3" aria-hidden="true" /> Giải ngân muộn
                    </Badge>
                  ) : (
                    <span className="text-xs text-fg-muted">Kịp hạn</span>
                  )}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}

function LockedPanel({ analysis }: { analysis: CaseAnalysis }) {
  const levers = nonCreditLevers(analysis.sme)
  const dnb = analysis.decision === 'DO_NOT_BORROW'
  return (
    <section aria-labelledby="lock-h" className="space-y-4">
      <Card variant="raised" className="border-danger">
        <CardHeader>
          <CardTitle id="lock-h" className="flex items-center gap-2 text-danger">
            <Lock className="size-5" aria-hidden="true" />
            {dnb ? 'Không nên vay' : 'Tư vấn không cần vay'}
          </CardTitle>
          <CardDescription>{analysis.decisionReason}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p className="flex flex-wrap items-center gap-2">
            {dnb ? <Badge variant="danger">Không nên vay</Badge> : <Badge variant="info">Tư vấn không cần vay</Badge>}
            Không có bảng so sánh vì lúc này vay thêm chưa giúp được khách. Dưới đây là những việc RM có thể cùng khách làm.
          </p>
          <NoBorrowWarning analysis={analysis} />
          {dnb ? (
            <p className="flex flex-wrap items-center gap-1 text-fg-muted">
              Lãi gộp so với chi phí vận hành{' '}
              <Figure fact={analysis.facts.get(analysis.p08.factId)}>{formatPct(analysis.p08.marginGap, 1)}</Figure>; chi phí vận hành một tháng{' '}
              <Figure fact={analysis.facts.get(analysis.p08.factId)}>{formatVnd(analysis.p08.opexMonthly)}</Figure>.
            </p>
          ) : null}
        </CardContent>
      </Card>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {levers.map((l) => (
          <Card key={l.id} variant="flat">
            <CardHeader>
              <CardTitle className="text-base">{l.title}</CardTitle>
              {l.isScenario ? <Badge variant="info" className="w-fit">Kịch bản giả định, không phải dự báo</Badge> : null}
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p className="text-fg-muted">{l.description}</p>
              {l.monthlyEffect > 0 ? (
                <p>
                  Tác động mỗi tháng:{' '}
                  <Figure fact={l.factIds[0] ? analysis.facts.get(l.factIds[0]) : undefined} id={l.factIds[0]}>
                    {formatVnd(l.monthlyEffect)}
                  </Figure>
                </p>
              ) : null}
              {l.oneOffEffect > 0 ? (
                <p>
                  Tác động một lần:{' '}
                  <Figure fact={l.factIds[0] ? analysis.facts.get(l.factIds[0]) : undefined} id={l.factIds[0]}>
                    {formatVnd(l.oneOffEffect)}
                  </Figure>
                </p>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  )
}
