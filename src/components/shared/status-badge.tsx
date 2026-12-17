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
import type { Decision, PriorityCode } from '@/engine/types'
import type { CaseState } from '@/store/caseStore'

type Tone = NonNullable<BadgeProps['variant']>
interface Meta {
  label: string
  tone: Tone
  icon: LucideIcon
}

export const CASE_STATE_META: Readonly<Record<CaseState, Meta>> = {
  DETECTED: { label: 'Đã phát hiện', tone: 'info', icon: CircleDashed },
  INVESTIGATING: { label: 'Đang thu thập', tone: 'info', icon: SearchCheck },
  WAITING_FOR_CUSTOMER: { label: 'Chờ khách trả lời', tone: 'warning', icon: Hourglass },
  EVALUATING: { label: 'Đang đánh giá', tone: 'info', icon: Gauge },
  PENDING_RM_REVIEW: { label: 'Chờ RM rà soát', tone: 'warning', icon: FileSearch },
  APPROVED: { label: 'RM đã ký nội dung', tone: 'success', icon: ShieldCheck },
  RELEASED: { label: 'Đã gửi khách', tone: 'success', icon: Send },
  RETURNED: { label: 'Trả lại', tone: 'warning', icon: RotateCcw },
  CLOSED: { label: 'Đã đóng', tone: 'neutral', icon: MinusCircle },
  REVOKED: { label: 'Dừng do thu hồi đồng ý', tone: 'danger', icon: Lock },
}

export const PRIORITY_META: Readonly<Record<PriorityCode, Meta>> = {
  P1: { label: 'P1 · Khẩn', tone: 'p1', icon: Flame },
  P2: { label: 'P2 · Theo dõi', tone: 'p2', icon: Clock },
  P3: { label: 'P3 · Thấp', tone: 'p3', icon: CircleDashed },
}

export const DECISION_META: Readonly<Record<Decision, Meta>> = {
  NO_ACTION: { label: 'Chưa cần hành động', tone: 'neutral', icon: CheckCircle2 },
  BUFFER_ONLY: { label: 'Chỉ cần đệm an toàn', tone: 'info', icon: Layers },
  BORROW: { label: 'Có thể cân nhắc vay', tone: 'success', icon: HandCoins },
  NON_CREDIT: { label: 'Giải pháp ngoài tín dụng', tone: 'info', icon: Layers },
  COMBINED: { label: 'Kết hợp nhiều nguồn', tone: 'success', icon: Layers },
  DO_NOT_BORROW: { label: 'Không nên vay thêm', tone: 'danger', icon: Ban },
  CONDITIONAL: { label: 'Có điều kiện', tone: 'warning', icon: TriangleAlert },
  NO_FEASIBLE_PLAN: { label: 'Chưa có phương án phù hợp', tone: 'danger', icon: XCircle },
  INSUFFICIENT_DATA: { label: 'Thiếu dữ liệu', tone: 'warning', icon: CircleHelp },
}

export type EvidenceTier = 'A' | 'B' | 'C'
export const TIER_META: Readonly<Record<EvidenceTier, Meta>> = {
  A: { label: 'Tier A · Ngân hàng xác thực', tone: 'tier-a', icon: ShieldCheck },
  B: { label: 'Tier B · Đối chiếu chéo', tone: 'tier-b', icon: SearchCheck },
  C: { label: 'Tier C · Chưa xác thực', tone: 'tier-c', icon: ShieldQuestion },
}

export type StatusSpec =
  | { kind: 'state'; value: CaseState }
  | { kind: 'priority'; value: PriorityCode }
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
      return PRIORITY_META[p.value]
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
