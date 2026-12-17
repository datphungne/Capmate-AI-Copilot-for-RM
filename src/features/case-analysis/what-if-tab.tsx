import { useId, useState, type ReactNode } from 'react'
import { Plus, RotateCcw, Timer, Trash2, Zap } from 'lucide-react'
import { CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { AdvisoryNotice, FactChip } from '@/components/shared'
import { Badge, Button, Card, Input, Slider, Switch, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, toast } from '@/components/ui'
import { businessToken } from '@/data/cases'
import { DEFAULT_DELTAS } from '@/engine/analyze'
import type { CaseAnalysis } from '@/engine/analyze'
import { fmtDate, weekLabel } from '@/engine/dates'
import { factId } from '@/engine/facts'
import { vndFull, vndShort } from '@/engine/text'
import type { CashDelta, WhatIfDeltas, Weights } from '@/engine/types'
import { cn } from '@/lib/utils'
import { newTraceId, useAuditStore } from '@/store/auditStore'
import { useWhatIfStore } from '@/store/whatIfStore'
import { ConsentHalted, DECISION_LABEL, Money, SectionTitle, SignedVnd, useAnalysisView } from './shared'

/* ------------------------------------------------------------------ helpers */

const fmtNum = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 })
const WEIGHT_KEYS = ['C', 'T', 'R', 'E'] as const
type WeightKey = (typeof WEIGHT_KEYS)[number]
const WEIGHT_LABEL: Record<WeightKey, string> = { C: 'C · Chi phí', T: 'T · Thời gian', R: 'R · Khả năng trả nợ', E: 'E · Bằng chứng' }
const FLOOR = 10

/** Integer-percent weights. Moving one key redistributes the rest proportionally above the 10% floor; sum stays 100. */
function rebalanceWeights(cur: Record<WeightKey, number>, key: WeightKey, raw: number): Record<WeightKey, number> {
  const v = Math.min(100 - 3 * FLOOR, Math.max(FLOOR, Math.round(raw)))
  const others = WEIGHT_KEYS.filter((k) => k !== key)
  const target = 100 - v
  const excessNow = others.reduce((s, k) => s + (cur[k] - FLOOR), 0)
  const room = target - FLOOR * others.length
  const exact = others.map((k) => FLOOR + (excessNow > 0 ? ((cur[k] - FLOOR) / excessNow) * room : room / others.length))
  const floors = exact.map(Math.floor)
  let rest = target - floors.reduce((a, b) => a + b, 0)
  const order = exact.map((x, i) => ({ i, frac: x - Math.floor(x) })).sort((a, b) => b.frac - a.frac)
  for (const o of order) {
    if (rest <= 0) break
    floors[o.i] = (floors[o.i] ?? 0) + 1
    rest -= 1
  }
  const out = { ...cur, [key]: v }
  others.forEach((k, i) => {
    out[k] = floors[i] ?? FLOOR
  })
  return out
}

function toPercents(w: Weights): Record<WeightKey, number> {
  return { C: Math.round(w.C * 100), T: Math.round(w.T * 100), R: Math.round(w.R * 100), E: Math.round(w.E * 100) }
}

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
  onCommit,
  hint,
  disabled,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  display: ReactNode
  onChange: (v: number) => void
  onCommit?: () => void
  hint?: ReactNode
  disabled?: boolean
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium">{label}</span>
        <span className="font-figure text-sm tabular-nums">{display}</span>
      </div>
      <Slider
        value={[value]}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        thumbLabels={[label]}
        onValueChange={(v) => onChange(v[0] ?? value)}
        onValueCommit={() => onCommit?.()}
      />
      {hint ? <p className="text-xs text-fg-muted">{hint}</p> : null}
    </div>
  )
}

function SwitchRow({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  const id = useId()
  return (
    <div className="flex items-start justify-between gap-3">
      <label htmlFor={id} className="space-y-0.5 text-sm">
        <span className="block font-medium">{label}</span>
        <span className="block text-xs text-fg-muted">{hint}</span>
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  )
}

function signed(n: number, unit = ''): string {
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmtNum.format(Math.abs(n))}${unit}`
}

/* ------------------------------------------------------------------ comparison */

function topThree(a: CaseAnalysis) {
  return a.ranking.slice(0, 3)
}

function CompareTable({ base, sim, simulated }: { base: CaseAnalysis; sim: CaseAnalysis; simulated: boolean }) {
  const bf = base.forecast
  const sf = sim.forecast
  const caseId = sim.caseId
  const bTop = topThree(base)
  const sTop = topThree(sim)
  const flip = (bTop[0]?.productId ?? '') !== (sTop[0]?.productId ?? '')

  const numRow = (label: string, bFact: string, sFact: string, bv: number, sv: number) => (
    <TableRow key={label}>
      <TableCell className="font-medium">{label}</TableCell>
      <TableCell numeric><Money fact={base.facts.get(bFact)} /></TableCell>
      <TableCell numeric><Money fact={sim.facts.get(sFact)} /></TableCell>
      <TableCell numeric>{simulated ? <SignedVnd value={sv - bv} /> : <span className="text-fg-muted">0</span>}</TableCell>
    </TableRow>
  )
  const textChanged = (a: string, b: string) => (simulated && a !== b ? <Badge variant="warning">Đổi</Badge> : <span className="text-fg-muted">Không đổi</span>)

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Chỉ số</TableHead>
            <TableHead className="text-right">Baseline (đã khoá)</TableHead>
            <TableHead className="text-right">Simulated</TableHead>
            <TableHead className="text-right">Chênh lệch</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {numRow('Nhu cầu vốn N', bf.factIds.N, sf.factIds.N, bf.N, sf.N)}
          {numRow(`Đáy min B(k) (tuần ${bf.minWeek} → ${sf.minWeek})`, bf.factIds.minB, sf.factIds.minB, bf.minB, sf.minB)}
          {numRow('Đệm S', bf.factIds.S, sf.factIds.S, bf.S, sf.S)}
          <TableRow>
            <TableCell className="font-medium">Số tuần âm</TableCell>
            <TableCell numeric><span className="mr-1.5 font-figure tabular-nums">{bf.negWeeks}</span><FactChip fact={base.facts.get(factId(caseId, 'NEGW'))} /></TableCell>
            <TableCell numeric><span className="mr-1.5 font-figure tabular-nums">{sf.negWeeks}</span><FactChip fact={sim.facts.get(factId(caseId, 'NEGW'))} /></TableCell>
            <TableCell numeric><span className="font-figure tabular-nums">{simulated ? signed(sf.negWeeks - bf.negWeeks) : '0'}</span></TableCell>
          </TableRow>
          <TableRow>
            <TableCell className="font-medium">Quyết định</TableCell>
            <TableCell><span className="mr-1.5">{DECISION_LABEL[base.decision]}</span><FactChip fact={base.facts.get(factId(caseId, 'DECISION'))} /></TableCell>
            <TableCell><span className="mr-1.5">{DECISION_LABEL[sim.decision]}</span><FactChip fact={sim.facts.get(factId(caseId, 'DECISION'))} /></TableCell>
            <TableCell className="text-right">{textChanged(base.decision, sim.decision)}</TableCell>
          </TableRow>
          <TableRow>
            <TableCell className="font-medium">Regime</TableCell>
            <TableCell><span className="mr-1.5">{base.regime.label}</span><FactChip fact={base.facts.get(factId(caseId, 'REGIME'))} /></TableCell>
            <TableCell><span className="mr-1.5">{sim.regime.label}</span><FactChip fact={sim.facts.get(factId(caseId, 'REGIME'))} /></TableCell>
            <TableCell className="text-right">{textChanged(base.regime.id, sim.regime.id)}</TableCell>
          </TableRow>
          {[0, 1, 2].map((i) => {
            const b = bTop[i]
            const s = sTop[i]
            const changed = simulated && b?.productId !== s?.productId
            return (
              <TableRow key={i} className={cn(changed && 'bg-warning-soft/50')}>
                <TableCell className="font-medium">Xếp hạng #{i + 1}</TableCell>
                <TableCell>
                  {b ? (
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs">{b.productId}</span>
                      <span className="font-figure tabular-nums">{b.score?.score.toFixed(2)}</span>
                      <FactChip fact={base.facts.get(factId(caseId, b.productId, 'SCORE'))} />
                    </span>
                  ) : '—'}
                </TableCell>
                <TableCell>
                  {s ? (
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs">{s.productId}</span>
                      <span className="font-figure tabular-nums">{s.score?.score.toFixed(2)}</span>
                      <FactChip fact={sim.facts.get(factId(caseId, s.productId, 'SCORE'))} />
                    </span>
                  ) : '—'}
                </TableCell>
                <TableCell className="text-right">
                  {changed ? <Badge variant="warning">{i === 0 && flip ? 'Đảo hạng #1' : 'Đổi hạng'}</Badge> : <span className="text-fg-muted">Không đổi</span>}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}

/* ------------------------------------------------------------------ overlay chart */

interface TipProps {
  active?: boolean
  payload?: readonly { payload?: { k: number; base: number; sim: number } }[]
}

function OverlayTip({ active, payload }: TipProps) {
  const p = payload?.[0]?.payload
  if (!active || !p) return null
  return (
    <div className="space-y-0.5 rounded-md border border-border bg-surface-raised px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold">{p.k === 0 ? 'B(0)' : `Tuần ${p.k} · ${weekLabel(p.k)}`}</p>
      <p className="font-figure tabular-nums text-fg-muted">Baseline {vndFull(p.base)}</p>
      <p className="font-figure tabular-nums">Simulated {vndFull(p.sim)}</p>
    </div>
  )
}

function OverlayChart({ base, sim }: { base: CaseAnalysis; sim: CaseAnalysis }) {
  const data = base.forecast.B.map((b, k) => ({ k, base: b, sim: sim.forecast.B[k] ?? b }))
  const label = `Biểu đồ so sánh B(k): baseline đáy ${vndFull(base.forecast.minB)} ở tuần ${base.forecast.minWeek}; simulated đáy ${vndFull(sim.forecast.minB)} ở tuần ${sim.forecast.minWeek}.`
  return (
    <div className="space-y-2">
      <div role="img" aria-label={label} className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 12, right: 16, bottom: 4, left: 8 }}>
            <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 3" />
            <XAxis dataKey="k" type="number" domain={[0, 26]} ticks={[0, 4, 8, 13, 17, 21, 26]} tickFormatter={(k: number) => (k === 0 ? 'B(0)' : `W${k}`)} tick={{ fill: 'var(--fg-muted)', fontSize: 11 }} stroke="var(--border-strong)" />
            <YAxis width={72} tickFormatter={(v: number) => vndShort(v)} tick={{ fill: 'var(--fg-muted)', fontSize: 11 }} stroke="var(--border-strong)" />
            <Tooltip content={<OverlayTip />} isAnimationActive={false} cursor={{ stroke: 'var(--border-strong)' }} />
            <ReferenceLine y={0} stroke="var(--fg-muted)" strokeWidth={1.5} />
            <ReferenceLine y={sim.forecast.S} stroke="var(--info)" strokeDasharray="6 4" ifOverflow="extendDomain" label={{ value: `Đệm S ${vndShort(sim.forecast.S)}`, position: 'insideTopRight', fill: 'var(--info)', fontSize: 11 }} />
            <Line dataKey="base" type="monotone" stroke="var(--fg-muted)" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
            <Line dataKey="sim" type="monotone" stroke="var(--accent)" strokeWidth={2.5} dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-fg-muted" aria-label="Chú giải">
        <li><span aria-hidden className="mr-1.5 inline-block h-0.5 w-5 border-t-2 border-dashed border-fg-muted align-middle" />Baseline (đã khoá)</li>
        <li><span aria-hidden className="mr-1.5 inline-block h-0.5 w-5 bg-accent align-middle" />Simulated</li>
        <li><span aria-hidden className="mr-1.5 inline-block h-0.5 w-5 border-t-2 border-dashed border-info align-middle" />Đệm S</li>
      </ul>
    </div>
  )
}

/* ------------------------------------------------------------------ cash shocks */

const PRESETS: readonly { label: string; week: number }[] = [
  { label: 'Thưởng Tết', week: 10 },
  { label: 'Thuế TNDN (CIT)', week: 17 },
]

function CashShockForm({ shocks, onChange }: { shocks: readonly CashDelta[]; onChange: (next: readonly CashDelta[]) => void }) {
  const [label, setLabel] = useState('')
  const [week, setWeek] = useState('10')
  const [amount, setAmount] = useState('')
  const [kind, setKind] = useState<'out' | 'in'>('out')
  const [error, setError] = useState<string | null>(null)
  const labelId = useId()
  const weekId = useId()
  const amountId = useId()

  const add = () => {
    const w = Number(week)
    const a = Number(amount)
    if (!label.trim()) return setError('Nhập tên khoản (ví dụ Thưởng Tết).')
    if (!Number.isInteger(w) || w < 1 || w > 26) return setError('Tuần phải là số nguyên từ 1 đến 26.')
    if (!Number.isFinite(a) || a <= 0) return setError('Số tiền phải lớn hơn 0 (VND).')
    setError(null)
    onChange([...shocks, { week: w, amount: kind === 'out' ? -Math.round(a) : Math.round(a), label: label.trim() }])
    setLabel('')
    setAmount('')
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Khoản mẫu">
        {PRESETS.map((p) => (
          <Button key={p.label} variant="outline" size="sm" onClick={() => { setLabel(p.label); setWeek(String(p.week)); setKind('out') }}>
            {p.label} · W{p.week}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_5.5rem_1fr]">
        <div className="space-y-1">
          <label htmlFor={labelId} className="text-xs font-medium">Tên khoản</label>
          <Input id={labelId} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Ví dụ: Thưởng Tết" aria-invalid={error !== null && !label.trim()} />
        </div>
        <div className="space-y-1">
          <label htmlFor={weekId} className="text-xs font-medium">Tuần</label>
          <Input id={weekId} type="number" min={1} max={26} value={week} onChange={(e) => setWeek(e.target.value)} className="font-figure" />
        </div>
        <div className="space-y-1">
          <label htmlFor={amountId} className="text-xs font-medium">Số tiền (VND)</label>
          <Input id={amountId} type="number" min={0} step={1000000} value={amount} onChange={(e) => setAmount(e.target.value)} className="font-figure" />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div role="radiogroup" aria-label="Loại khoản" className="inline-flex rounded-md border border-border-strong p-0.5">
          {(['out', 'in'] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={cn('rounded-sm px-3 py-1 text-xs font-semibold transition-colors duration-150', kind === k ? 'bg-secondary text-secondary-fg' : 'text-fg-muted hover:text-fg')}
            >
              {k === 'out' ? 'Chi thêm' : 'Thu thêm'}
            </button>
          ))}
        </div>
        <Button size="sm" onClick={add}><Plus aria-hidden /> Thêm khoản</Button>
        {error ? <p role="alert" className="text-xs text-danger">{error}</p> : null}
      </div>
      {shocks.length === 0 ? (
        <p className="text-xs text-fg-muted">Chưa có khoản thu chi bất thường. Thêm khoản để xem B(k) thay đổi ngay.</p>
      ) : (
        <ul className="space-y-1.5">
          {shocks.map((s, i) => (
            <li key={`${s.label}-${s.week}-${i}`} className="flex items-center justify-between gap-2 rounded-md border border-border-subtle bg-surface px-3 py-1.5 text-sm">
              <span>
                <span className="font-medium">{s.label}</span> · tuần {s.week} ({weekLabel(s.week)}){' '}
                <span className={cn('font-figure tabular-nums', s.amount < 0 ? 'text-danger' : 'text-success')}>{s.amount < 0 ? '−' : '+'}{vndFull(Math.abs(s.amount))}</span>
              </span>
              <Button variant="ghost" size="icon-sm" aria-label={`Xoá khoản ${s.label} tuần ${s.week}`} onClick={() => onChange(shocks.filter((_, j) => j !== i))}>
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ tab */

export function WhatIfTab() {
  const { caseId, sme, baseline, analysis, simulated, consentActive } = useAnalysisView()
  const deltas = useWhatIfStore((s) => s.byCase[caseId] ?? DEFAULT_DELTAS)
  const storePatch = useWhatIfStore((s) => s.patch)
  const storeReset = useWhatIfStore((s) => s.reset)
  const append = useAuditStore((s) => s.append)

  if (!consentActive) return <ConsentHalted caseId={caseId} />

  const patch = (d: Partial<WhatIfDeltas>) => {
    storePatch(caseId, d)
    if (!useWhatIfStore.getState().isSimulated(caseId)) storeReset(caseId)
  }
  const logRun = (detail: string) =>
    append({
      actor: 'rm:RM_0412',
      actorKind: 'rm',
      action: 'WHAT_IF_RUN',
      caseId,
      businessToken: businessToken(caseId),
      detail: `What-If (mô phỏng, không ghi đè baseline): ${detail}`,
      traceId: newTraceId(),
      consentVersion: null,
    })
  const reset = () => {
    storeReset(caseId)
    logRun('đặt lại về baseline')
    toast.success('Đã đặt lại What-If', 'Số liệu quay về baseline đã khoá.')
  }

  const slack0 = baseline.forecast.slackDays
  const hasCrit = sme.crit !== ''
  const openingRange = Math.max(1_000_000_000, Math.ceil((2 * Math.max(baseline.forecast.N, Math.abs(baseline.forecast.B[0] ?? 0))) / 1_000_000_000) * 1_000_000_000)
  const weights = toPercents(deltas.weights ?? analysis.weights)
  const weightSum = WEIGHT_KEYS.reduce((s, k) => s + weights[k], 0)
  const urgentShift = slack0 === null ? 0 : -Math.min(10, slack0)

  const setWeight = (k: WeightKey, v: number) => {
    const next = rebalanceWeights(weights, k, v)
    patch({ weights: { C: next.C / 100, T: next.T / 100, R: next.R / 100, E: next.E / 100 } })
  }
  const flipNote =
    simulated && (baseline.ranking[0]?.productId ?? '') !== (analysis.ranking[0]?.productId ?? '')
      ? `Hạng #1 đổi từ ${baseline.ranking[0]?.productId ?? '—'} sang ${analysis.ranking[0]?.productId ?? '—'}.`
      : null

  return (
    <div className="space-y-6 pt-4">
      <AdvisoryNotice />

      <Card className="flex flex-wrap items-center justify-between gap-3 p-4" aria-live="polite">
        <div className="flex flex-wrap items-center gap-2">
          {simulated ? <Badge variant="warning">Simulated</Badge> : <Badge variant="tier-a">Baseline đã khoá</Badge>}
          <span className="inline-flex items-center gap-1.5 text-sm">
            <Timer aria-hidden className="size-4 text-fg-muted" />
            Tính lại trong <span className="font-figure font-semibold tabular-nums">{analysis.computeMs.toFixed(2)}</span> ms
            <Badge variant={analysis.computeMs < 1000 ? 'success' : 'danger'}>{analysis.computeMs < 1000 ? 'dưới mục tiêu 1 giây' : 'vượt 1 giây'}</Badge>
          </span>
          <Badge variant="neutral">0 lần gọi LLM</Badge>
          {flipNote ? <Badge variant="warning">{flipNote}</Badge> : null}
        </div>
        <Button variant="outline" onClick={reset} disabled={!simulated}>
          <RotateCcw aria-hidden /> Đặt lại baseline
        </Button>
      </Card>
      <p className="text-xs text-fg-muted">Giá trị mô phỏng không bao giờ ghi đè baseline đã khoá (FR-15). Mọi con số bên dưới là kịch bản, không phải dự báo.</p>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card aria-labelledby="wi-cash" className="space-y-5 p-5">
          <SectionTitle id="wi-cash">Dòng tiền</SectionTitle>
          <SliderRow
            label="Dòng tiền vào"
            value={deltas.inflowPct}
            min={-50}
            max={50}
            step={1}
            display={`${signed(deltas.inflowPct)}%`}
            onChange={(v) => patch({ inflowPct: v })}
            onCommit={() => logRun(`dòng tiền vào ${signed(deltas.inflowPct)}%`)}
          />
          <SliderRow
            label="Dòng tiền ra"
            value={deltas.outflowPct}
            min={-50}
            max={50}
            step={1}
            display={`${signed(deltas.outflowPct)}%`}
            onChange={(v) => patch({ outflowPct: v })}
            onCommit={() => logRun(`dòng tiền ra ${signed(deltas.outflowPct)}%`)}
          />
          <SliderRow
            label="Dịch chuyển dòng tiền vào (tuần)"
            value={deltas.inflowShiftWeeks}
            min={-4}
            max={8}
            step={1}
            display={deltas.inflowShiftWeeks === 0 ? '0 tuần' : `${deltas.inflowShiftWeeks > 0 ? 'trễ' : 'sớm'} ${Math.abs(deltas.inflowShiftWeeks)} tuần`}
            hint="Số dương: khách hàng trả chậm. Số âm: thu sớm."
            onChange={(v) => patch({ inflowShiftWeeks: v })}
            onCommit={() => logRun(`dịch dòng tiền vào ${deltas.inflowShiftWeeks} tuần`)}
          />
          <SliderRow
            label="Thay đổi tiền mặt đầu kỳ B(0)"
            value={deltas.openingCashDelta}
            min={-openingRange}
            max={openingRange}
            step={1_000_000}
            display={`${deltas.openingCashDelta < 0 ? '−' : deltas.openingCashDelta > 0 ? '+' : ''}${vndFull(Math.abs(deltas.openingCashDelta))}`}
            onChange={(v) => patch({ openingCashDelta: v })}
            onCommit={() => logRun(`tiền mặt đầu kỳ ${signed(deltas.openingCashDelta)} VND`)}
          />
        </Card>

        <Card aria-labelledby="wi-buffer" className="space-y-5 p-5">
          <SectionTitle id="wi-buffer">Đệm và ngày tới hạn</SectionTitle>
          <div className="space-y-2">
            <p id="wi-buffer-label" className="text-sm font-medium">Đệm an toàn S (P05)</p>
            <div role="radiogroup" aria-labelledby="wi-buffer-label" className="inline-flex rounded-md border border-border-strong p-0.5">
              {([7, 14, 21] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={deltas.bufferDays === d}
                  onClick={() => {
                    patch({ bufferDays: d })
                    logRun(`đệm ${d} ngày`)
                  }}
                  className={cn('rounded-sm px-4 py-1.5 text-sm font-semibold transition-colors duration-150', deltas.bufferDays === d ? 'bg-secondary text-secondary-fg' : 'text-fg-muted hover:text-fg')}
                >
                  {d} ngày
                </button>
              ))}
            </div>
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
              S = <Money fact={analysis.facts.get(analysis.forecast.factIds.S)} className="text-xs" />
            </p>
          </div>

          <div className="space-y-3">
            <SliderRow
              label="Dịch ngày thanh toán tới hạn"
              value={deltas.criticalDateShiftDays}
              min={slack0 === null ? 0 : -slack0}
              max={slack0 === null ? 0 : 30}
              step={1}
              disabled={!hasCrit}
              display={`${signed(deltas.criticalDateShiftDays)} ngày`}
              onChange={(v) => patch({ criticalDateShiftDays: v })}
              onCommit={() => logRun(`ngày tới hạn ${signed(deltas.criticalDateShiftDays)} ngày`)}
              hint={
                hasCrit && analysis.forecast.criticalDate ? (
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    Hạn {fmtDate(analysis.forecast.criticalDate)}, slack <span className="font-figure tabular-nums">{analysis.forecast.slackDays}</span> ngày
                    <FactChip fact={analysis.facts.get(analysis.forecast.factIds.slack)} />
                  </span>
                ) : (
                  'Hồ sơ không có khoản phải trả quan trọng nên không dịch ngày.'
                )
              }
            />
            <Button
              variant={deltas.criticalDateShiftDays === urgentShift && urgentShift !== 0 ? 'accent' : 'outline'}
              size="sm"
              disabled={!hasCrit || urgentShift === 0}
              onClick={() => {
                patch({ criticalDateShiftDays: urgentShift })
                logRun(`Urgent counterfactual ${urgentShift} ngày`)
              }}
            >
              <Zap aria-hidden /> Urgent counterfactual: {urgentShift === 0 ? '−10 ngày' : `${urgentShift} ngày`}
            </Button>
            <p className="text-xs text-fg-muted">Mô phỏng khoản phải trả đến sớm hơn 10 ngày. Với SME0001, slack còn 10 ngày chuyển sang regime Urgent và đảo hạng #1.</p>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card aria-labelledby="wi-ev" className="space-y-4 p-5">
          <SectionTitle id="wi-ev">Bằng chứng giả định</SectionTitle>
          <SwitchRow label="Tải đủ giấy tờ Thông tư 39" hint="Giả định khách đã nộp và xác minh các giấy tờ còn thiếu." checked={deltas.uploadDocs} onChange={(v) => { patch({ uploadDocs: v }); logRun(`uploadDocs=${v}`) }} />
          <SwitchRow label="OCR hợp đồng được RM xác nhận" hint="Nguồn đơn hàng chuyển Tier C → Tier B." checked={deltas.ocrVerified} onChange={(v) => { patch({ ocrVerified: v }); logRun(`ocrVerified=${v}`) }} />
          <SwitchRow label="RM chứng nhận danh sách hàng tồn" hint="Hàng tồn kho chuyển Tier C → Tier B." checked={deltas.stockCertified} onChange={(v) => { patch({ stockCertified: v }); logRun(`stockCertified=${v}`) }} />
          <SwitchRow label="Nguồn trả nợ có ngày xác định" hint="RM xác nhận ngày thu cho kế hoạch chưa có nguồn trả theo ngày." checked={deltas.repaymentDated} onChange={(v) => { patch({ repaymentDated: v }); logRun(`repaymentDated=${v}`) }} />
        </Card>

        <Card aria-labelledby="wi-shock" className="space-y-4 p-5">
          <SectionTitle id="wi-shock">Khoản thu chi bất thường ΔB</SectionTitle>
          <CashShockForm
            shocks={deltas.cashDeltas}
            onChange={(next) => {
              patch({ cashDeltas: next })
              logRun(`${next.length} khoản thu chi bất thường`)
            }}
          />
        </Card>
      </div>

      <Card aria-labelledby="wi-weights" className="space-y-4 p-5">
        <SectionTitle
          id="wi-weights"
          aside={
            <div className="flex items-center gap-2">
              <Badge variant={weightSum === 100 ? 'success' : 'danger'}>Tổng {(weightSum / 100).toFixed(2).replace('.', ',')}</Badge>
              <Button variant="outline" size="sm" disabled={deltas.weights === null} onClick={() => { patch({ weights: null }); logRun('trọng số theo regime') }}>
                Dùng trọng số regime ({analysis.regime.label})
              </Button>
            </div>
          }
        >
          Trọng số ưu tiên của RM
        </SectionTitle>
        <p className="text-sm text-fg-muted">Mỗi trọng số tối thiểu 0,10 và tổng luôn bằng 1,00; kéo một thanh thì ba thanh còn lại tự cân bằng.</p>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {WEIGHT_KEYS.map((k) => (
            <SliderRow
              key={k}
              label={WEIGHT_LABEL[k]}
              value={weights[k]}
              min={FLOOR}
              max={100 - 3 * FLOOR}
              step={1}
              display={(weights[k] / 100).toFixed(2).replace('.', ',')}
              onChange={(v) => setWeight(k, v)}
              onCommit={() => logRun(`trọng số ${k}=${(weights[k] / 100).toFixed(2)}`)}
            />
          ))}
        </div>
        <p className="flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
          Trọng số đang dùng:
          {WEIGHT_KEYS.map((k) => (
            <FactChip key={k} fact={analysis.facts.get(factId(caseId, 'W', k))}>
              {k} = {(analysis.weights[k]).toFixed(2).replace('.', ',')}
            </FactChip>
          ))}
        </p>
      </Card>

      <Card aria-labelledby="wi-compare" className="space-y-4 p-5">
        <SectionTitle id="wi-compare" aside={simulated ? <Badge variant="warning">Simulated</Badge> : <Badge variant="neutral">Chưa thay đổi tham số</Badge>}>
          So sánh baseline và simulated
        </SectionTitle>
        {!simulated ? <p className="text-sm text-fg-muted">Kéo một thanh trượt, bật công tắc hoặc thêm khoản bất thường để xem chênh lệch. Hiện hai cột đang bằng nhau.</p> : null}
        <CompareTable base={baseline} sim={analysis} simulated={simulated} />
        <OverlayChart base={baseline} sim={analysis} />
      </Card>
    </div>
  )
}
