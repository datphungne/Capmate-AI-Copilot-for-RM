import { useId, useMemo, useState } from 'react'
import { BlurFade } from '@/components/ui/magic'
import { useReducedMotion } from 'motion/react'
import { Table2 } from 'lucide-react'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AdvisoryNotice, FactChip } from '@/components/shared'
import { Badge, Button, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui'
import { buildView } from '@/engine/analyze'
import { fmtDate, weekLabel } from '@/engine/dates'
import { factId } from '@/engine/facts'
import { vndFull, vndShort } from '@/engine/text'
import { cn } from '@/lib/utils'
import { ConsentHalted, Money, SectionTitle, SignedVnd, localFact, useAnalysisView } from './shared'

interface Point {
  k: number
  B: number
  pos: number
  neg: number
}

interface TipProps {
  active?: boolean
  payload?: readonly { payload?: Point }[]
}

function ChartTip({ active, payload }: TipProps) {
  const p = payload?.[0]?.payload
  if (!active || !p) return null
  return (
    <div className="rounded-md border border-border bg-surface-raised px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold">{p.k === 0 ? 'B(0) · số dư mở' : `Tuần ${p.k} · ${weekLabel(p.k)}`}</p>
      <p className={cn('font-figure tabular-nums', p.B < 0 && 'text-danger')}>{vndFull(p.B)}</p>
    </div>
  )
}

const TICKS = [0, 4, 8, 13, 17, 21, 26]

export function ForecastTab() {
  const { analysis, caseId, simulated, consentActive, sme } = useAnalysisView()
  const reduce = useReducedMotion()
  const [showTable, setShowTable] = useState(false)
  const tableId = useId()
  const f = analysis.forecast
  const facts = analysis.facts

  const view = useMemo(() => buildView(sme, analysis.deltas), [sme, analysis.deltas])
  const data = useMemo<Point[]>(() => f.B.map((b, k) => ({ k, B: b, pos: Math.max(b, 0), neg: Math.min(b, 0) })), [f.B])

  if (!consentActive) return <ConsentHalted caseId={caseId} />

  const critX = f.slackDays !== null && f.slackDays >= 0 && f.slackDays / 7 <= 26 ? f.slackDays / 7 : null
  const summary =
    `Dự báo 26 tuần: số dư mở ${vndFull(f.B[0] ?? 0)}; thấp nhất ${vndFull(f.minB)} ở tuần ${f.minWeek}; ` +
    `${f.negWeeks} tuần âm (${f.negWeeksNear} trong tuần 1–13, ${f.negWeeksMedium} trong tuần 14–26); ` +
    `đệm S ${vndFull(f.S)}; ` +
    (f.recoveryWeek ? `phục hồi trên đệm ở tuần ${f.recoveryWeek}; ` : 'không phục hồi trên đệm trong 26 tuần; ') +
    `B(26) ${vndFull(f.b26)}.` +
    (f.criticalDate ? ` Ngày thanh toán tới hạn ${fmtDate(f.criticalDate)}, còn ${f.slackDays} ngày.` : '')

  const negNear = localFact(caseId, 'NEGW-1-13', f.negWeeksNear, 'count', 'Số tuần âm trong tuần 1–13', 'Tier A', 'đếm k = 1..13 với B(k) < 0')
  const negMed = localFact(caseId, 'NEGW-14-26', f.negWeeksMedium, 'count', 'Số tuần âm trong tuần 14–26', 'Tier A', 'đếm k = 14..26 với B(k) < 0')
  const sens14 = f.sensitivity.find((s) => s.days === 14)

  return (
    <div className="space-y-6 pt-4">
      <AdvisoryNotice />
      <Card aria-labelledby="fc-chart" className="space-y-4 p-5">
        <SectionTitle
          id="fc-chart"
          aside={
            <div className="flex items-center gap-2">
              {simulated ? <Badge variant="warning">Simulated</Badge> : <Badge variant="tier-a">Baseline đã khoá</Badge>}
              <Button
                variant="outline"
                size="sm"
                aria-expanded={showTable}
                aria-controls={tableId}
                onClick={() => setShowTable((v) => !v)}
              >
                <Table2 aria-hidden /> {showTable ? 'Ẩn bảng dữ liệu' : 'Xem bảng dữ liệu'}
              </Button>
            </div>
          }
        >
          Số dư B(k) 26 tuần
        </SectionTitle>
        <p className="text-sm text-fg-muted">{summary}</p>

        <div role="img" aria-label={summary} className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 20, right: 16, bottom: 4, left: 8 }}>
              <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 3" />
              <ReferenceArea x1={13} x2={26} fill="var(--surface-sunken)" fillOpacity={0.6} ifOverflow="extendDomain" />
              <XAxis
                dataKey="k"
                type="number"
                domain={[0, 26]}
                ticks={TICKS}
                tickFormatter={(k: number) => (k === 0 ? 'B(0)' : `W${k}`)}
                tick={{ fill: 'var(--fg-muted)', fontSize: 11 }}
                stroke="var(--border-strong)"
              />
              <YAxis
                width={72}
                tickFormatter={(v: number) => vndShort(v)}
                tick={{ fill: 'var(--fg-muted)', fontSize: 11 }}
                stroke="var(--border-strong)"
              />
              <Tooltip content={<ChartTip />} cursor={{ stroke: 'var(--border-strong)' }} isAnimationActive={false} />
              <Area dataKey="pos" baseValue={0} type="monotone" stroke="none" fill="var(--secondary)" fillOpacity={0.18} isAnimationActive={!reduce} legendType="none" />
              <Area dataKey="neg" baseValue={0} type="monotone" stroke="none" fill="var(--danger)" fillOpacity={0.4} isAnimationActive={!reduce} legendType="none" />
              <ReferenceLine y={0} stroke="var(--fg-muted)" strokeWidth={1.5} label={{ value: '0', position: 'insideLeft', fill: 'var(--fg-muted)', fontSize: 11 }} />
              <ReferenceLine
                y={f.S}
                stroke="var(--info)"
                strokeDasharray="6 4"
                ifOverflow="extendDomain"
                label={{ value: `Đệm S ${vndShort(f.S)}`, position: 'insideTopRight', fill: 'var(--info)', fontSize: 11 }}
              />
              <ReferenceLine x={13} stroke="var(--border-strong)" label={{ value: 'W1–13 | W14–26', position: 'top', fill: 'var(--fg-muted)', fontSize: 11 }} />
              {critX !== null ? (
                <ReferenceLine
                  x={critX}
                  stroke="var(--warning)"
                  strokeWidth={2}
                  label={{ value: f.criticalDate ? `Hạn ${fmtDate(f.criticalDate).slice(0, 5)}` : '', position: 'insideTopLeft', fill: 'var(--warning)', fontSize: 11 }}
                />
              ) : null}
              <Line dataKey="B" type="monotone" stroke="var(--accent)" strokeWidth={2.5} dot={false} activeDot={{ r: 4, fill: 'var(--accent)' }} isAnimationActive={!reduce} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-fg-muted" aria-label="Chú giải">
          <li><span aria-hidden className="mr-1.5 inline-block h-0.5 w-5 bg-accent align-middle" />B(k)</li>
          <li><span aria-hidden className="mr-1.5 inline-block size-3 rounded-xs bg-danger/40 align-middle" />Vùng âm</li>
          <li><span aria-hidden className="mr-1.5 inline-block h-0.5 w-5 border-t-2 border-dashed border-info align-middle" />Đệm S</li>
          <li><span aria-hidden className="mr-1.5 inline-block h-3 w-0.5 bg-warning align-middle" />Ngày tới hạn</li>
          <li><span aria-hidden className="mr-1.5 inline-block size-3 rounded-xs bg-surface-sunken align-middle ring-1 ring-border" />W14–26</li>
        </ul>

        {showTable ? (
          <div id={tableId} role="region" aria-label="Bảng dữ liệu dự báo 26 tuần" tabIndex={0} className="max-h-96 overflow-auto rounded-lg border border-border-subtle">
            <Table>
              <TableHeader className="sticky top-0 bg-surface-raised">
                <TableRow>
                  <TableHead>Tuần</TableHead>
                  <TableHead>Thời gian</TableHead>
                  <TableHead className="text-right">Dòng vào (VND)</TableHead>
                  <TableHead className="text-right">Dòng ra (VND)</TableHead>
                  <TableHead className="text-right">B(k) (VND)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell className="font-medium">0</TableCell>
                  <TableCell className="text-fg-muted">Số dư mở</TableCell>
                  <TableCell numeric>—</TableCell>
                  <TableCell numeric>—</TableCell>
                  <TableCell numeric><Money fact={facts.get(f.factIds.B0)} /></TableCell>
                </TableRow>
                {Array.from({ length: 26 }, (_, i) => i + 1).map((k) => (
                  <TableRow key={k} className={cn(k === f.minWeek && 'bg-accent-soft/50', k === 14 && 'border-t-2 border-border-strong')}>
                    <TableCell className="font-medium">
                      {k}
                      {k === f.minWeek ? <Badge variant="accent" className="ml-2">đáy</Badge> : null}
                    </TableCell>
                    <TableCell className="text-fg-muted">{weekLabel(k)}</TableCell>
                    <TableCell numeric>{vndFull(view.inflows[k - 1] ?? 0)}</TableCell>
                    <TableCell numeric>{vndFull(view.outflows[k - 1] ?? 0)}</TableCell>
                    <TableCell numeric><Money fact={facts.get(factId(caseId, `B${k}`))} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="px-3 py-2 text-xs text-fg-muted">Dòng vào và dòng ra là đầu vào Tier A của B(k); công thức B(k) trên chip từng tuần. Hàng viền đậm là ranh giới W1–13 và W14–26.</p>
          </div>
        ) : null}
      </Card>

      <section aria-label="Tóm tắt chia W1–13 và W14–26" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <BlurFade delay={0.0} className="h-full"><Card className="h-full space-y-1 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-fg-muted">Tuần âm W1–13</p>
          <p className="flex items-center gap-1.5 text-lg font-semibold"><span className="font-figure tabular-nums">{f.negWeeksNear}</span> <FactChip fact={negNear} /></p>
        </Card></BlurFade>
        <BlurFade delay={0.04} className="h-full"><Card className="h-full space-y-1 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-fg-muted">Tuần âm W14–26</p>
          <p className="flex items-center gap-1.5 text-lg font-semibold"><span className="font-figure tabular-nums">{f.negWeeksMedium}</span> <FactChip fact={negMed} /></p>
        </Card></BlurFade>
        <BlurFade delay={0.08} className="h-full"><Card className="h-full space-y-1 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-fg-muted">Đáy min B(k), tuần {f.minWeek}</p>
          <Money fact={facts.get(f.factIds.minB)} className="text-sm font-semibold" />
        </Card></BlurFade>
        <BlurFade delay={0.12} className="h-full"><Card className="h-full space-y-1 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-fg-muted">B(26)</p>
          <Money fact={facts.get(factId(caseId, 'B26'))} className="text-sm font-semibold" />
        </Card></BlurFade>
      </section>

      <Card aria-labelledby="fc-p05" className="space-y-3 p-5">
        <SectionTitle id="fc-p05">Độ nhạy đệm P05: 7 / 14 / 21 ngày</SectionTitle>
        <p className="text-sm text-fg-muted">S = max(ngày/30 × OpEx_tháng; 30.000.000) làm tròn 1.000; N = max(0, S − min B). Đây là mô phỏng độ nhạy, không phải dự báo mới.</p>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Đệm</TableHead>
                <TableHead className="text-right">S (VND)</TableHead>
                <TableHead className="text-right">N (VND)</TableHead>
                <TableHead className="text-right">N so với 14 ngày</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {f.sensitivity.map((s) => {
                const sFact = localFact(caseId, `S${s.days}`, s.S, 'VND', `Đệm S với ${s.days} ngày OpEx`, 'Tier A', `max(${s.days}/30 × OpEx_tháng; 30.000.000) làm tròn 1.000`)
                const active = analysis.deltas.bufferDays === s.days
                return (
                  <TableRow key={s.days} className={cn(active && 'bg-accent-soft/50')}>
                    <TableCell className="font-medium">
                      {s.days} ngày {active ? <Badge variant="accent" className="ml-2">đang dùng</Badge> : null}
                    </TableCell>
                    <TableCell numeric><Money fact={sFact} /></TableCell>
                    <TableCell numeric><Money fact={facts.get(factId(caseId, `N${s.days}`))} /></TableCell>
                    <TableCell numeric>{sens14 ? <SignedVnd value={s.N - sens14.N} /> : '—'}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  )
}
