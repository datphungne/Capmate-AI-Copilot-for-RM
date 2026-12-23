import type { LucideIcon } from 'lucide-react'
import {
  Ban,
  CheckCircle2,
  CircleDashed,
  CircleHelp,
  Clock,
  FileSearch,
  Flame,
  Gauge,
  HandCoins,
  Hourglass,
  Layers,
  Lock,
  MinusCircle,
  RotateCcw,
  SearchCheck,
  Send,
  ShieldCheck,
  ShieldQuestion,
  TriangleAlert,
  XCircle,
} from 'lucide-react'
import { Badge, type BadgeProps } from '@/components/ui/badge'
import type { Decision, PriorityCode, Triage } from '@/engine/types'
import type { CaseState } from '@/store/caseStore'

type Tone = NonNullable<BadgeProps['variant']>
interface Meta {
  label: string
  tone: Tone
  icon: LucideIcon
}

export const CASE_STATE_META: Readonly<Record<CaseState, Meta>> = {
  DETECTED: { label: 'Mới phát hiện', tone: 'info', icon: CircleDashed },
  INVESTIGATING: { label: 'Đang tìm hiểu', tone: 'info', icon: SearchCheck },
  WAITING_FOR_CUSTOMER: { label: 'Chờ khách bổ sung', tone: 'warning', icon: Hourglass },
  EVALUATING: { label: 'Đang so sánh', tone: 'info', icon: Gauge },
  PENDING_RM_REVIEW: { label: 'Chờ RM duyệt', tone: 'warning', icon: FileSearch },
  APPROVED: { label: 'RM đã ký', tone: 'success', icon: ShieldCheck },
  RELEASED: { label: 'Đã gửi khách', tone: 'success', icon: Send },
  RETURNED: { label: 'Cần làm rõ', tone: 'warning', icon: RotateCcw },
  CLOSED: { label: 'Đã đóng', tone: 'neutral', icon: MinusCircle },
  REVOKED: { label: 'Đã dừng', tone: 'danger', icon: Lock },
}

export const PRIORITY_META: Readonly<Record<PriorityCode, Meta>> = {
  P1: { label: 'Gấp', tone: 'p1', icon: Flame },
  P2: { label: 'Cần sớm', tone: 'p2', icon: Clock },
  P3: { label: 'Chưa gấp', tone: 'p3', icon: CircleDashed },
}

/** CIC 3-5 or overdue clients sit in P3 by rule, so "Chưa gấp" would contradict a near deadline. */
export const NON_CREDIT_PRIORITY_META: Meta = { label: 'Tư vấn không vay', tone: 'info', icon: Layers }
/** What P3 holds, for legends and filters. */
export const P3_HINT = 'Gồm khách thiếu tiền sau tuần 13 và khách nợ nhóm 3–5 hoặc quá hạn, chỉ tư vấn không vay'

export const DECISION_META: Readonly<Record<Decision, Meta>> = {
  NO_ACTION: { label: 'Dòng tiền ổn', tone: 'neutral', icon: CheckCircle2 },
  BUFFER_ONLY: { label: 'Chỉ cần thêm dự phòng', tone: 'info', icon: Layers },
  BORROW: { label: 'Có thể cân nhắc vay', tone: 'success', icon: HandCoins },
  NON_CREDIT: { label: 'Tư vấn không cần vay', tone: 'info', icon: Layers },
  COMBINED: { label: 'Kết hợp nhiều nguồn', tone: 'success', icon: Layers },
  DO_NOT_BORROW: { label: 'Không nên vay', tone: 'danger', icon: Ban },
  CONDITIONAL: { label: 'Cần thêm giấy tờ', tone: 'warning', icon: TriangleAlert },
  NO_FEASIBLE_PLAN: { label: 'Chưa có phương án phù hợp', tone: 'danger', icon: XCircle },
  INSUFFICIENT_DATA: { label: 'Thiếu dữ liệu', tone: 'warning', icon: CircleHelp },
}

export type EvidenceTier = 'A' | 'B' | 'C'
export const TIER_META: Readonly<Record<EvidenceTier, Meta>> = {
  A: { label: 'Số liệu ngân hàng', tone: 'tier-a', icon: ShieldCheck },
  B: { label: 'Đã đối chiếu', tone: 'tier-b', icon: SearchCheck },
  C: { label: 'Chưa xác minh', tone: 'tier-c', icon: ShieldQuestion },
}

export type StatusSpec =
  | { kind: 'state'; value: CaseState }
  | { kind: 'priority'; value: PriorityCode; route?: Triage['route'] }
  | { kind: 'decision'; value: Decision }
  | { kind: 'tier'; value: EvidenceTier | `Tier ${EvidenceTier}` }

export type StatusBadgeProps = StatusSpec & {
  className?: string
  /** show only the icon and short code visually; full label stays available to screen readers */
  compact?: boolean
}

export function statusMeta(p: StatusSpec): Meta {
  switch (p.kind) {
    case 'state':
      return CASE_STATE_META[p.value]
    case 'priority':
      return p.route === 'NON_CREDIT_ONLY' ? NON_CREDIT_PRIORITY_META : PRIORITY_META[p.value]
    case 'decision':
      return DECISION_META[p.value]
    case 'tier':
      return TIER_META[(p.value.slice(-1) as EvidenceTier)]
  }
}

/** Status pill: tone + icon + Vietnamese label, so meaning never depends on color alone. */
export function StatusBadge({ className, compact = false, ...p }: StatusBadgeProps) {
  const meta = statusMeta(p as StatusSpec)
  const Icon = meta.icon
  const shortLabel = p.kind === 'tier' || p.kind === 'priority' ? meta.label.split(' · ')[0] : meta.label
  return (
    <Badge variant={meta.tone} className={className} title={compact ? meta.label : undefined}>
      <Icon aria-hidden className="size-3" />
      {compact ? (
        <>
          <span aria-hidden>{shortLabel}</span>
          <span className="sr-only">{meta.label}</span>
        </>
      ) : (
        meta.label
      )}
    </Badge>
  )
}
