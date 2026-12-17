import { useMemo, type ReactNode } from 'react'
import { ShieldOff } from 'lucide-react'
import { FactChip } from '@/components/shared'
import { Card } from '@/components/ui'
import { registerCaseFacts } from '@/data/cases'
import type { Decision, Fact, FactSource, FactUnit } from '@/engine'
import { vndFull } from '@/engine/text'
import { cn } from '@/lib/utils'
import { useCase } from '@/features/case/case-context'
import { isConsentActive, useConsentStore } from '@/store/consentStore'

/** Case context plus curated facts registered in both stores (idempotent) and the consent gate. */
export function useAnalysisView() {
  const ctx = useCase()
  useMemo(() => {
    registerCaseFacts(ctx.baseline)
    if (ctx.analysis !== ctx.baseline) registerCaseFacts(ctx.analysis)
  }, [ctx.baseline, ctx.analysis])
  const consentActive = useConsentStore((s) => isConsentActive(s.byCase[ctx.caseId]))
  return { ...ctx, consentActive }
}

/** A provenance-carrying value that is derived in the UI from engine inputs (not stored in the engine Fact Store). */
export function localFact(
  caseId: string,
  suffix: string,
  value: number | string,
  unit: FactUnit,
  label: string,
  source: FactSource,
  formula?: string,
): Fact {
  const id = `F-${caseId}-${suffix}`
  return formula === undefined ? { id, value, unit, label, source } : { id, value, unit, label, source, formula }
}

/** VND at full precision in mono tabular-nums, followed by its fact chip. */
export function Money({ fact, className, chip = true }: { fact: Fact | undefined; className?: string; chip?: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className={cn('font-figure tabular-nums', typeof fact?.value === 'number' && fact.value < 0 && 'text-danger', className)}>
        {fact && typeof fact.value === 'number' ? vndFull(fact.value) : '—'}
      </span>
      {chip ? <FactChip fact={fact} /> : null}
    </span>
  )
}

export function SignedVnd({ value, className }: { value: number; className?: string }) {
  const sign = value > 0 ? '+' : value < 0 ? '−' : ''
  return (
    <span className={cn('font-figure tabular-nums', value > 0 ? 'text-warning' : value < 0 ? 'text-success' : 'text-fg-muted', className)}>
      {sign}
      {vndFull(Math.abs(value))}
    </span>
  )
}

export function SectionTitle({ id, children, aside }: { id: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id={id} className="text-lg font-semibold">
        {children}
      </h2>
      {aside}
    </div>
  )
}

export const DECISION_LABEL: Readonly<Record<Decision, string>> = {
  NO_ACTION: 'Không cần hành động (N = 0)',
  BUFFER_ONLY: 'Chỉ cần bổ sung đệm',
  BORROW: 'Có phương án vay phù hợp',
  NON_CREDIT: 'Giải pháp phi tín dụng',
  COMBINED: 'Phương án kết hợp',
  DO_NOT_BORROW: 'DO_NOT_BORROW (khoá P08)',
  CONDITIONAL: 'CONDITIONAL (chờ bằng chứng)',
  NO_FEASIBLE_PLAN: 'Không có phương án khả thi',
  INSUFFICIENT_DATA: 'Thiếu dữ liệu',
}

/** Shown instead of any number when consent is revoked (trigger T08, fail closed). */
export function ConsentHalted({ caseId }: { caseId: string }) {
  return (
    <Card role="alert" className="flex flex-col items-start gap-3 border-danger p-6">
      <span className="flex size-12 items-center justify-center rounded-full bg-danger-soft text-danger">
        <ShieldOff aria-hidden className="size-6" />
      </span>
      <h2 className="text-xl font-semibold">Phân tích đã dừng do đồng ý dữ liệu bị thu hồi</h2>
      <p className="max-w-2xl text-sm text-fg-muted">
        Hồ sơ {caseId} có ít nhất một phạm vi đồng ý (sao kê, hoá đơn điện tử, CIC) ở trạng thái đã thu hồi. Theo quy tắc đồng ý dữ liệu và trigger T08, công cụ ngừng truy vấn dữ liệu, không hiển thị
        số liệu dự báo hay What-If, và bản nháp chưa phát hành bị vô hiệu. Khi khách hàng cấp lại đủ 3 phạm vi, hệ thống chạy lại phân tích từ snapshot mới.
      </p>
    </Card>
  )
}

export const ADVISORY_LINE = 'Advisory output only - not a credit approval decision'
