import { loanTerm } from '@/engine/loanTerm'
import { Timer, Trophy } from 'lucide-react'
import { Badge, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui'
import type { CaseAnalysis } from '@/engine/analyze'
import type { ProductEvaluation, RankingRow, ScoreBreakdown } from '@/engine/types'
import { formatPct, formatVnd } from '@/lib/format'
import { cn } from '@/lib/utils'
import { CRITERIA, CRITERION_KEYS, derivedFact, Figure, planFact, Stage1Badge } from './decision-shared'

const SCORE_FORMAT = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

interface RankingProps {
  analysis: CaseAnalysis
  rows: readonly RankingRow[]
}

function findPlan(analysis: CaseAnalysis, productId: string): ProductEvaluation | undefined {
  return analysis.products.find((p) => p.productId === productId)
}

/** Four labelled bars, one per criterion. Values are the engine's [0,1] components. */
function CriteriaBars({ score, compact = false }: { score: ScoreBreakdown; compact?: boolean }) {
  return (
    <dl className={cn('grid gap-x-4', compact ? 'w-44 gap-y-1' : 'gap-y-3 sm:grid-cols-2')}>
      {CRITERION_KEYS.map((k) => {
        const percent = Math.round(score[k] * 100)
        return (
          <div key={k} className={compact ? 'grid grid-cols-[4.75rem_1fr] items-center gap-2' : 'space-y-1.5'}>
            <dt className={cn('text-fg-muted', compact ? 'text-left text-2xs' : 'text-sm')}>{CRITERIA[k].short}</dt>
            <dd className="flex items-center gap-2">
              <span aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-sunken">
                <span className="block h-full rounded-full bg-accent" style={{ width: `${percent}%` }} />
              </span>
              <span className={compact ? 'sr-only' : 'w-8 text-right text-sm font-semibold tabular-nums'}>{percent}</span>
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

/** The answer first: which plan ranks #1 and what it costs. */
export function BestPlanCard({ analysis, rows }: RankingProps) {
  const best = rows.find((r) => r.rank === 1)
  const plan = best ? findPlan(analysis, best.productId) : undefined
  if (!best || !plan) return null
  const facts = [
    { label: 'Vay được', suffix: 'Q', value: formatVnd(best.q, { compact: true }), note: `${formatPct(best.coverPct, 0)} số vốn cần` },
    { label: 'Tổng chi phí', suffix: 'COST', value: formatVnd(best.cost, { compact: true }), note: `${formatPct(best.costPctOfQ, 2)} số vay` },
  ]
  return (
    <Card variant="raised" className="grid gap-6 p-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-10">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-sm font-semibold text-accent">
          <Trophy className="size-4" aria-hidden="true" /> Xếp hạng cao nhất
        </p>
        <h3 className="mt-1.5 text-2xl font-bold tracking-tight">{plan.name}</h3>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-fg-muted">
          {plan.lender} <span className="font-mono text-xs">{plan.productId}</span> <Stage1Badge state={best.stage1} />
        </p>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
          {facts.map((f) => (
            <div key={f.suffix}>
              <dt className="text-sm text-fg-muted">{f.label}</dt>
              <dd className="text-xl font-bold">
                <Figure fact={planFact(analysis, best.productId, f.suffix)}>{f.value}</Figure>
              </dd>
              <dd className="text-xs text-fg-muted">{f.note}</dd>
            </div>
          ))}
          <div>
            <dt className="text-sm text-fg-muted">Tiền về sau</dt>
            <dd className="text-xl font-bold tabular-nums">{best.disbursementDays} ngày</dd>
            <dd className={cn('text-xs', best.late ? 'font-semibold text-danger' : 'text-fg-muted')}>{best.late ? 'Muộn hơn hạn trả' : 'Kịp hạn trả'}</dd>
          </div>
        </dl>
        {plan.sizing ? <p className="mt-4 text-sm text-fg-muted">{loanTerm(plan.sizing, analysis.forecast).text}</p> : null}
      </div>
      {plan.score ? (
        <div className="min-w-0 border-t border-border-subtle pt-5 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0">
          <p className="text-sm text-fg-muted">Điểm tổng hợp</p>
          <p className="mb-4 text-4xl font-bold tracking-tight">
            <Figure fact={planFact(analysis, best.productId, 'SCORE')}>{SCORE_FORMAT.format(best.score)}</Figure>
          </p>
          <CriteriaBars score={plan.score} />
        </div>
      ) : null}
    </Card>
  )
}

function RankingTableRow({ analysis, row }: { analysis: CaseAnalysis; row: RankingRow }) {
  const plan = findPlan(analysis, row.productId)
  const term = plan?.sizing ? loanTerm(plan.sizing, analysis.forecast) : null
  const isSupplementary = row.role === 'SUPPLEMENTARY'
  const fact = (suffix: string) => planFact(analysis, row.productId, suffix)
  const disbursementFact = derivedFact(
    analysis.caseId,
    `${row.productId}-DISB`,
    row.disbursementDays,
    'days',
    `${row.productId}: số ngày giải ngân`,
    'Tham số danh mục sản phẩm',
  )
  return (
    <TableRow className={isSupplementary ? 'bg-surface-sunken/50' : undefined}>
      <TableCell>
        {isSupplementary ? <Badge variant="neutral">Bổ sung</Badge> : <span className={cn('text-lg font-bold tabular-nums', row.rank === 1 ? 'text-accent' : 'text-fg-muted')}>{row.rank}</span>}
      </TableCell>
      <TableCell className="min-w-56">
        <p className="font-semibold">{plan?.name ?? row.productId}</p>
        <p className="text-xs text-fg-muted">
          {plan?.lender} · <span className="font-mono">{row.productId}</span>
        </p>
        <p className="mt-1.5 flex flex-wrap gap-1.5">
          <Stage1Badge state={row.stage1} />
          {row.late ? (
            <Badge variant="danger">
              <Timer className="size-3" aria-hidden="true" /> Tiền về muộn hơn hạn trả
            </Badge>
          ) : null}
        </p>
      </TableCell>
      <TableCell numeric>
        <Figure fact={fact('Q')}>{formatVnd(row.q, { compact: true })}</Figure>
        <div className="text-xs text-fg-muted">
          <Figure fact={fact('COVER')}>{formatPct(row.coverPct, 0)} số cần</Figure>
        </div>
      </TableCell>
      <TableCell numeric>
        <Figure fact={fact('RATE')}>{formatPct(row.ratePct, 1)}</Figure>
        <div className="whitespace-nowrap text-xs text-fg-muted">phí {formatPct(row.feePct, 2)}</div>
      </TableCell>
      <TableCell numeric>
        <Figure fact={disbursementFact}>{row.disbursementDays} ngày</Figure>
        <div className="whitespace-nowrap text-xs text-fg-muted">{term?.label ? `vay ${term.label}` : 'chưa chốt kỳ hạn'}</div>
      </TableCell>
      <TableCell numeric>
        <Figure fact={fact('COST')}>{formatVnd(row.cost, { compact: true })}</Figure>
        <div className="whitespace-nowrap text-xs text-fg-muted">{formatPct(row.costPctOfQ, 2)} số vay</div>
      </TableCell>
      <TableCell>{plan?.score ? <CriteriaBars score={plan.score} compact /> : '—'}</TableCell>
      <TableCell numeric className="text-base font-bold">
        <Figure fact={fact('SCORE')}>{SCORE_FORMAT.format(row.score)}</Figure>
      </TableCell>
    </TableRow>
  )
}

export function PlanRankingTable({ analysis, rows }: RankingProps) {
  return (
    <Card variant="raised" className="overflow-hidden">
      <Table>
        <caption className="sr-only">Xếp hạng phương án theo điểm</caption>
        <TableHeader>
          <TableRow>
            <TableHead>Hạng</TableHead>
            <TableHead>Phương án</TableHead>
            <TableHead className="text-right">Vay được</TableHead>
            <TableHead className="text-right">Lãi năm</TableHead>
            <TableHead className="text-right">Tiền về · Kỳ hạn</TableHead>
            <TableHead className="text-right">Tổng chi phí</TableHead>
            <TableHead>Theo tiêu chí</TableHead>
            <TableHead className="text-right">Điểm</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <RankingTableRow key={r.productId} analysis={analysis} row={r} />
          ))}
        </TableBody>
      </Table>
    </Card>
  )
}
