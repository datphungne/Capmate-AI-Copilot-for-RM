import { useId, useMemo, useState } from 'react'
import { BlurFade } from '@/components/ui/magic'
import { useReducedMotion } from 'motion/react'
import { Table2 } from 'lucide-react'
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { FactChip } from '@/components/shared'
import { Badge, Button, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui'
import { buildView } from '@/engine/analyze'
import { fmtDate, weekLabel } from '@/engine/dates'
import { factId } from '@/engine/facts'
import { vndFull, vndShort } from '@/engine/text'
import { CashHistoryCard } from '@/features/cash-history/cash-history-card'
import { ForecastReliability } from '@/features/cash-history/forecast-reliability'
import { lateScenario } from '@/features/cash-history/late-scenario'
import { useCashHistory } from '@/features/cash-history/use-cash-history'
import { cn } from '@/lib/utils'
import { ConsentHalted, Money, SectionTitle, SignedVnd, localFact, useAnalysisView } from './shared'

interface Point {
  k: number
  B: number
  pos: number
  neg: number
  late: number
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
      <p className="font-semibold">{p.k === 0 ? 'Hôm nay · số dư hiện có' : `Tuần ${p.k} · ${weekLabel(p.k)}`}</p>
      <p className={cn('font-figure tabular-nums', p.B < 0 && 'text-danger')}>{vndFull(p.B)}</p>
    </div>
  )
}

const TICKS = [0, 4, 8, 13, 17, 21, 26]

export function ForecastTab() {
  const { caseId, consentActive } = useAnalysisView()
  return consentActive ? <ForecastView /> : <ConsentHalted caseId={caseId} />
}

function ForecastView() {
  const { analysis, caseId, simulated, sme } = useAnalysisView()
  const { state: history, retry } = useCashHistory(caseId)
  const late = useMemo(() => lateScenario(analysis), [analysis])
  const reduce = useReducedMotion()
  const [showTable, setShowTable] = useState(false)
  const tableId = useId()
  const f = analysis.forecast
  const facts = analysis.facts

  const view = useMemo(() => buildView(sme, analysis.deltas), [sme, analysis.deltas])
  const data = useMemo<Point[]>(() => f.B.map((b, k) => ({ k, B: b, pos: Math.max(b, 0), neg: Math.min(b, 0), late: late.forecast.B[k] ?? b })), [f.B, late])

  const critX = f.slackDays !== null && f.slackDays >= 0 && f.slackDays / 7 <= 26 ? f.slackDays / 7 : null
  const summary =
    `Dự báo 26 tuần: hiện có ${vndFull(f.B[0] ?? 0)}; thấp nhất ${vndFull(f.minB)} ở tuần ${f.minWeek}; ` +
    `${f.negWeeks} tuần thiếu tiền; ` +
    `mức tiền an toàn ${vndFull(f.S)}; ` +
    (f.recoveryWeek ? `trở lại mức an toàn từ tuần ${f.recoveryWeek}; ` : 'chưa trở lại mức an toàn trong 26 tuần; ') +
    `cuối kỳ còn ${vndFull(f.b26)}.` +
    (f.criticalDate ? ` Hạn trả ${fmtDate(f.criticalDate)}, còn ${f.slackDays} ngày.` : '')

  const negNear = localFact(caseId, 'NEGW-1-13', f.negWeeksNear, 'count', 'Số tuần âm trong tuần 1–13', 'Tier A', 'đếm k = 1..13 với B(k) < 0')
  const negMed = localFact(caseId, 'NEGW-14-26', f.negWeeksMedium, 'count', 'Số tuần âm trong tuần 14–26', 'Tier A', 'đếm k = 14..26 với B(k) < 0')
  const sens14 = f.sensitivity.find((s) => s.days === 14)

  return (
    <div className="space-y-6 pt-4">
      <CashHistoryCard audience="rm" state={history} onRetry={retry} />

      <Card aria-labelledby="fc-chart" className="space-y-4 p-5">
        <SectionTitle
          id="fc-chart"
          aside={
            <div className="flex items-center gap-2">
              {simulated ? <Badge variant="warning">Mô phỏng</Badge> : <Badge variant="tier-a">Số liệu gốc</Badge>}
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
          Dự báo 26 tuần tới
        </SectionTitle>
        <p className="text-sm text-fg-muted">{summary}</p>

        <div role="img" aria-label={summary} className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 20, right: 16, bottom: 4, left: 8 }}>
              <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 3" />
              <ReferenceArea x1={13} x2={26} fill="var(--bg-sunken)" fillOpacity={0.6} ifOverflow="extendDomain" />
              <XAxis
                dataKey="k"
                type="number"
                domain={[0, 26]}
                ticks={TICKS}
                tickFormatter={(k: number) => (k === 0 ? 'Nay' : `T${k}`)}
                tick={{ fill: 'var(--text-secondary)', fontSize: 11 }}
                stroke="var(--border-strong)"
              />
              <YAxis
                width={72}
                tickFormatter={(v: number) => vndShort(v)}
                tick={{ fill: 'var(--text-secondary)', fontSize: 11 }}
                stroke="var(--border-strong)"
              />
              <Tooltip content={<ChartTip />} cursor={{ stroke: 'var(--border-strong)' }} isAnimationActive={false} />
              <Area dataKey="pos" baseValue={0} type="monotone" stroke="none" fill="var(--accent)" fillOpacity={0.18} isAnimationActive={!reduce} legendType="none" />
              <Area dataKey="neg" baseValue={0} type="monotone" stroke="none" fill="var(--danger)" fillOpacity={0.4} isAnimationActive={!reduce} legendType="none" />
              <ReferenceLine y={0} stroke="var(--text-secondary)" strokeWidth={1.5} label={{ value: '0', position: 'insideLeft', fill: 'var(--text-secondary)', fontSize: 11 }} />
              <ReferenceLine
                y={f.S}
                stroke="var(--info)"
                strokeDasharray="6 4"
                ifOverflow="extendDomain"
                label={{ value: `Mức an toàn ${vndShort(f.S)}`, position: 'insideBottomRight', fill: 'var(--info)', fontSize: 11 }}
              />
              <ReferenceLine x={13} stroke="var(--border-strong)" label={{ value: 'Quý tới | Quý sau', position: 'top', fill: 'var(--text-secondary)', fontSize: 11 }} />
              {critX !== null ? (
                <ReferenceLine
                  x={critX}
                  stroke="var(--warning)"
                  strokeWidth={2}
                  label={{ value: f.criticalDate ? `Hạn ${fmtDate(f.criticalDate).slice(0, 5)}` : '', position: 'insideTopLeft', fill: 'var(--warning)', fontSize: 11 }}
                />
              ) : null}
              <Line dataKey="late" type="monotone" stroke="var(--warning)" strokeWidth={2} strokeDasharray="6 4" dot={false} activeDot={false} isAnimationActive={false} />
              <Line dataKey="B" type="monotone" stroke="var(--accent)" strokeWidth={2.5} dot={false} activeDot={{ r: 4, fill: 'var(--accent)' }} isAnimationActive={!reduce} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-fg-muted" aria-label="Chú giải">
          <li><span aria-hidden className="mr-1.5 inline-block h-0.5 w-5 bg-accent align-middle" />Số dư dự kiến</li>
          <li><span aria-hidden className="mr-1.5 inline-block h-0.5 w-5 border-t-2 border-dashed border-warning align-middle" />Nếu khách trả chậm 2 tuần</li>
          <li><span aria-hidden className="mr-1.5 inline-block size-3 rounded-xs bg-danger/40 align-middle" />Vùng âm</li>
          <li><span aria-hidden className="mr-1.5 inline-block h-0.5 w-5 border-t-2 border-dashed border-info align-middle" />Mức tiền an toàn</li>
          <li><span aria-hidden className="mr-1.5 inline-block h-3 w-0.5 bg-warning align-middle" />Hạn trả</li>
          <li><span aria-hidden className="mr-1.5 inline-block size-3 rounded-xs bg-surface-sunken align-middle ring-1 ring-border" />W14–26</li>
        </ul>

        <ForecastReliability analysis={analysis} late={late} history={history.status === 'ready' ? history.history : null} />

        {showTable ? (
          <div id={tableId} role="region" aria-label="Bảng dữ liệu dự báo 26 tuần" tabIndex={0} className="max-h-96 overflow-auto rounded-lg border border-border-subtle">
            <Table>
              <TableHeader className="sticky top-0 bg-surface-raised">
                <TableRow>
                  <TableHead>Tuần</TableHead>
                  <TableHead>Thời gian</TableHead>
                  <TableHead className="text-right">Tiền vào</TableHead>
                  <TableHead className="text-right">Tiền ra</TableHead>
                  <TableHead className="text-right">Số dư</TableHead>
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
                      {k === f.minWeek ? <Badge variant="accent" className="ml-2">thấp nhất</Badge> : null}
                    </TableCell>
                    <TableCell className="text-fg-muted">{weekLabel(k)}</TableCell>
                    <TableCell numeric>{vndFull(view.inflows[k - 1] ?? 0)}</TableCell>
                    <TableCell numeric>{vndFull(view.outflows[k - 1] ?? 0)}</TableCell>
                    <TableCell numeric><Money fact={facts.get(factId(caseId, `B${k}`))} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="px-3 py-2 text-xs text-fg-muted">Tiền vào và tiền ra lấy từ dữ liệu đã xác minh. Bấm ƒ để xem cách tính từng tuần. Hàng viền đậm ngăn quý tới và quý sau.</p>
          </div>
        ) : null}
      </Card>

      <section aria-label="Tóm tắt theo quý" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <BlurFade delay={0.0} className="h-full"><Card className="h-full space-y-1 p-4">
          <p className="text-sm text-fg-muted">Số tuần thiếu tiền, quý tới</p>
          <p className="flex items-center gap-1.5 text-lg font-semibold"><span className="font-figure tabular-nums">{f.negWeeksNear}</span> <FactChip fact={negNear} /></p>
        </Card></BlurFade>
        <BlurFade delay={0.04} className="h-full"><Card className="h-full space-y-1 p-4">
          <p className="text-sm text-fg-muted">Số tuần thiếu tiền, quý sau</p>
          <p className="flex items-center gap-1.5 text-lg font-semibold"><span className="font-figure tabular-nums">{f.negWeeksMedium}</span> <FactChip fact={negMed} /></p>
        </Card></BlurFade>
        <BlurFade delay={0.08} className="h-full"><Card className="h-full space-y-1 p-4">
          <p className="text-sm text-fg-muted">Lúc tiền thấp nhất · tuần {f.minWeek}</p>
          <Money fact={facts.get(f.factIds.minB)} className="text-sm font-semibold" />
        </Card></BlurFade>
        <BlurFade delay={0.12} className="h-full"><Card className="h-full space-y-1 p-4">
          <p className="text-sm text-fg-muted">Còn lại sau 26 tuần</p>
          <Money fact={facts.get(factId(caseId, 'B26'))} className="text-sm font-semibold" />
        </Card></BlurFade>
      </section>

      <Card aria-labelledby="fc-p05" className="space-y-3 p-5">
        <SectionTitle id="fc-p05">Giữ dự phòng bao nhiêu ngày thì vừa?</SectionTitle>
        <p className="text-sm text-fg-muted">Giữ tiền đủ chi càng nhiều ngày thì số vốn cần càng lớn.</p>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Dự phòng</TableHead>
                <TableHead className="text-right">Mức tiền an toàn</TableHead>
                <TableHead className="text-right">Số vốn cần</TableHead>
                <TableHead className="text-right">So với 14 ngày</TableHead>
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
