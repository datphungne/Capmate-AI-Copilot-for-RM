import type { ReactNode } from 'react'
import { CheckCircle2, CircleHelp, MinusCircle, XCircle } from 'lucide-react'
import { FactChip } from '@/components/shared'
import type { CaseAnalysis } from '@/engine/analyze'
import type { Fact, FactUnit, RegimeId, RuleId, RuleState, Stage1State } from '@/engine/types'
import { Badge } from '@/components/ui'
import { cn } from '@/lib/utils'

export const CRITERION_KEYS = ['C', 'T', 'R', 'E'] as const
export type CriterionKey = (typeof CRITERION_KEYS)[number]

/** The engine scores C / T / R / E; people read these names. */
export const CRITERIA: Readonly<Record<CriterionKey, { label: string; short: string }>> = {
  C: { label: 'Chi phí', short: 'Chi phí' },
  T: { label: 'Tốc độ tiền về', short: 'Tốc độ' },
  R: { label: 'Khả năng trả nợ', short: 'Trả nợ' },
  E: { label: 'Độ chắc của giấy tờ', short: 'Giấy tờ' },
}

export const REGIME_REASON: Readonly<Record<RegimeId, string>> = {
  STANDARD: 'Còn hơn 14 ngày và giấy tờ gần đủ, nên cân đều các tiêu chí.',
  URGENT: 'Còn từ 14 ngày trở xuống, nên ưu tiên tiền về nhanh.',
  DOC_CONSTRAINED: 'Hộ kinh doanh hoặc thiếu từ 2 giấy tờ, nên ưu tiên phương án có bằng chứng chắc.',
}

export const RULE_SHORT: Readonly<Record<RuleId, string>> = {
  A01: 'Phạm vi',
  A02: 'Nợ CIC',
  A03: 'Số năm',
  A04: 'Doanh thu',
  A05: 'Ngành',
  A06: 'Liên kết',
  A07: 'Chuỗi',
  A08: 'Tài sản',
  A09: 'Nguồn vốn',
  A10: 'Tín chấp',
}

/** Plan-level fact registered by the engine: `F-{case}-{product}-{suffix}`. */
export function planFact(a: CaseAnalysis, productId: string, suffix: string): Fact | undefined {
  return a.facts.get(`F-${a.caseId}-${productId}-${suffix}`)
}

/**
 * Chip for a figure that comes straight from the product catalogue or a score component and is not stored
 * in the case Fact Store. The id is namespaced and the formula names the source.
 */
export function derivedFact(caseId: string, key: string, value: number | string, unit: FactUnit, label: string, formula: string): Fact {
  return { id: `F-${caseId}-${key}`, value, unit, label, source: 'Tier A', formula }
}

/** Compact fact chip: shows "ƒ" and opens provenance. */
export function Chip({ fact, id }: { fact: Fact | undefined; id?: string }) {
  return fact ? <FactChip fact={fact}>ƒ</FactChip> : <FactChip fact={undefined} id={id ?? 'fact'}>ƒ</FactChip>
}

export function Figure({ children, fact, id, className }: { children: ReactNode; fact: Fact | undefined; id?: string; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap', className)}>
      <span className="font-figure tabular-nums">{children}</span>
      <Chip fact={fact} id={id} />
    </span>
  )
}

export const STAGE1_META: Readonly<Record<Stage1State, { label: string; variant: 'success' | 'warning' | 'info' | 'danger' }>> = {
  COMPLETE: { label: 'Đủ điều kiện', variant: 'success' },
  PARTIAL: { label: 'Đủ một phần', variant: 'warning' },
  CONDITIONAL: { label: 'Cần bổ sung', variant: 'info' },
  BLOCKED: { label: 'Không đạt', variant: 'danger' },
}

export function Stage1Badge({ state }: { state: Stage1State }) {
  const m = STAGE1_META[state]
  return <Badge variant={m.variant}>{m.label}</Badge>
}

export const RULE_META: Readonly<Record<RuleState, { text: string; cls: string; Icon: typeof CheckCircle2 }>> = {
  PASS: { text: 'Đạt', cls: 'bg-success-soft text-success', Icon: CheckCircle2 },
  FAIL: { text: 'Không đạt', cls: 'bg-danger-soft text-danger', Icon: XCircle },
  UNKNOWN: { text: 'Chưa rõ', cls: 'bg-warning-soft text-warning', Icon: CircleHelp },
  'N/A': { text: 'Không áp dụng', cls: 'bg-surface-sunken text-fg-muted', Icon: MinusCircle },
}

/** Colour + icon + text, never colour alone. */
export function RuleStateLabel({ state, className }: { state: RuleState; className?: string }) {
  const m = RULE_META[state]
  return (
    <span title={m.text} className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-sm px-1.5 py-0.5 text-2xs font-semibold', m.cls, className)}>
      <m.Icon className="size-3" aria-hidden="true" />
      {state === 'N/A' ? <span className="sr-only">{m.text}</span> : m.text}
    </span>
  )
}

export function SectionTitle({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-xl font-bold tracking-tight text-fg">{children}</h2>
      {hint ? <p className="text-xs text-fg-muted">{hint}</p> : null}
    </div>
  )
}

/** Splits `[F-...]` tokens in draft text into inline chips. `mark` optionally wraps blocked phrases. */
export function renderWithChips(text: string, a: CaseAnalysis, mark?: (s: string, key: string) => ReactNode): ReactNode[] {
  const parts = text.split(/(\[F-[^\]\s]+\])/g)
  return parts.map((part, i) => {
    const m = /^\[(F-[^\]\s]+)\]$/.exec(part)
    if (m && m[1]) return <Chip key={`c${i}`} fact={a.facts.get(m[1])} id={m[1]} />
    return mark ? mark(part, `t${i}`) : <span key={`t${i}`}>{part}</span>
  })
}
