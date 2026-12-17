import { Inbox, Play } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router'
import { AdvisoryNotice, FactChip, PageHeader, StatMetric } from '@/components/shared'
import { Button, EmptyState, ErrorState, Skeleton } from '@/components/ui'
import type { Fact } from '@/engine/types'
import { fmtDate } from '@/engine/dates'
import { useProfile } from '@/features/settings/profile-store'
import { formatBillion } from '@/lib/format'
import { useAuthStore } from '@/store/authStore'
import { useAuditStore } from '@/store/auditStore'
import { useCaseStore } from '@/store/caseStore'
import { useDashboardScan, type ScanRow } from './dashboard-model'
import { NeedByWeek, PendingList, RecentActivity, UrgentList } from './dashboard-sections'

function agg(id: string, label: string, value: number, formula: string, unit: Fact['unit'] = 'count'): Fact {
  return { id: `agg.${id}`, value, unit, label, source: 'Tier A', formula }
}

const nf = new Intl.NumberFormat('vi-VN')

type MetricProps = React.ComponentProps<typeof StatMetric>

/** StatMetric with the fact chip placed under the value so long ids never squeeze the label. */
function Metric({ fact, hint, ...rest }: MetricProps) {
  return (
    <StatMetric
      {...rest}
      hint={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {hint}
          {fact}
        </span>
      }
    />
  )
}

function givenName(full: string): string {
  const parts = full.trim().split(/\s+/)
  return parts[parts.length - 1] ?? full
}

function DashboardSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Đang quét 1.350 hồ sơ" className="space-y-6">
      <Skeleton className="h-12 w-2/3" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-28 rounded-card" />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Skeleton className="h-96 rounded-card xl:col-span-2" />
        <Skeleton className="h-96 rounded-card" />
      </div>
    </div>
  )
}

function Content({ rows, asof }: { rows: readonly ScanRow[]; asof: string }) {
  const profile = useProfile()
  const role = useAuthStore((s) => s.role)
  const byCase = useCaseStore((s) => s.byCase)
  const intakes = useCaseStore((s) => s.intakes)
  const entries = useAuditStore((s) => s.entries)

  const stats = useMemo(() => {
    const active = rows.filter((r) => r.priority !== null && r.need > 0)
    const p1Due = rows.filter((r) => r.priority === 'P1' && r.slackDays !== null && r.slackDays <= 7).length
    const needTotal = active.reduce((s, r) => s + r.need, 0)
    const pending = Object.values(byCase).filter((c) => c.state === 'PENDING_RM_REVIEW').length
    const today = new Set([asof, new Date().toISOString().slice(0, 10)])
    const consent = entries.filter((e) => (e.action === 'CONSENT_GRANTED' || e.action === 'CONSENT_REVOKED') && today.has(e.ts.slice(0, 10))).length
    const blocked = entries.filter((e) => e.action === 'WORDING_BLOCKED').length
    const edited = new Set(entries.filter((e) => e.action === 'RM_EDIT' && e.caseId).map((e) => e.caseId)).size
    const drafted = new Set(entries.filter((e) => e.action === 'DRAFT_GENERATED' && e.caseId).map((e) => e.caseId)).size
    return { activeCount: active.length, p1Due, needTotal, pending, consent, blocked, edited, drafted }
  }, [rows, byCase, entries, asof])

  if (!role || !profile) return null
  const tokens = Object.fromEntries(Object.entries(intakes).map(([id, i]) => [id, i.businessToken]))
  const credit = role === 'credit'
  const risk = role === 'risk'
  const editRate = stats.drafted === 0 ? null : Math.min(100, Math.round((stats.edited / stats.drafted) * 100))

  const p1 = <Metric label="Ca P1 đến hạn ≤ 7 ngày" value={stats.p1Due} unit="hồ sơ" hint={<>{`trong ${nf.format(stats.activeCount)} hồ sơ cần vốn`} <FactChip fact={agg('p1_due_7d', 'Ca P1 có slack ≤ 7 ngày', stats.p1Due, 'đếm P1 với slack_days ≤ 7')} /></>} />
  const consent = <Metric label="Thay đổi đồng ý hôm nay" value={stats.consent} unit="lượt" hint={<>{`Ngày ${fmtDate(asof)}`} <FactChip fact={agg('consent_today', 'Lượt cấp hoặc thu hồi đồng ý trong ngày', stats.consent, 'đếm CONSENT_GRANTED + CONSENT_REVOKED trong nhật ký')} /></>} />
  const need = <Metric label="Tổng nhu cầu vốn trong hàng đợi" value={formatBillion(stats.needTotal, 0)} hint={<>{`${nf.format(stats.activeCount)} hồ sơ ưu tiên`} <FactChip fact={agg('need_total', 'Tổng N của các hồ sơ ưu tiên', stats.needTotal, 'Σ N(k) theo hàng đợi 06:00', 'VND')} /></>} />
  const drafts = (
    <Metric
      label={credit ? 'Gói hồ sơ chờ thẩm định' : 'Bản nháp chờ ký duyệt'}
      value={stats.pending}
      unit="hồ sơ"
      hint={credit ? 'Đọc và xuất gói sơ bộ' : 'RM cần xác nhận 5 cờ rủi ro'}
      fact={<FactChip fact={agg('pending_review', 'Hồ sơ ở trạng thái chờ RM rà soát', stats.pending, 'đếm PENDING_RM_REVIEW trong kho hồ sơ')} />}
    />
  )
  const edit = (
    <Metric
      label="Tỷ lệ RM chỉnh bản nháp"
      value={editRate === null ? '—' : editRate}
      unit={editRate === null ? undefined : '%'}
      hint={editRate === null ? 'Chưa có bản nháp nào' : `${stats.edited}/${stats.drafted} hồ sơ có bản nháp`}
      fact={<FactChip fact={agg('edit_rate', 'Tỷ lệ hồ sơ có RM chỉnh bản nháp', editRate ?? 0, 'hồ sơ có RM_EDIT / hồ sơ có DRAFT_GENERATED', '%')} />}
    />
  )
  const blocked = <Metric label="Cụm từ bị chặn" value={stats.blocked} unit="lần" hint="Bản nháp bị giữ lại trước khi gửi" fact={<FactChip fact={agg('blocked_wording', 'Số lần chặn cụm từ cấm', stats.blocked, 'đếm WORDING_BLOCKED trong nhật ký')} />} />

  const row = risk ? [p1, edit, blocked, consent] : credit ? [p1, drafts, need, consent] : [p1, drafts, need, consent]

  return (
    <div className="space-y-6">
      <PageHeader
        className="pb-0"
        eyebrow={`Hôm nay · snapshot ${fmtDate(asof)}`}
        title={`Chào ${givenName(profile.name)}`}
        description={
          risk
            ? 'Theo dõi tỷ lệ RM chỉnh sửa, cụm từ bị chặn và các thay đổi đồng ý trong ngày.'
            : credit
              ? 'Các gói hồ sơ đang chờ thẩm định và hồ sơ ưu tiên từ lần quét 06:00.'
              : 'Việc cần làm trước, từ lần quét 06:00 trên toàn danh mục.'
        }
        actions={
          role === 'rm' ? (
            <Button asChild variant="accent">
              <Link to="/app/queue">
                <Play aria-hidden />
                Mở hàng đợi
              </Link>
            </Button>
          ) : undefined
        }
      />
      <AdvisoryNotice compact />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {row.map((m, i) => (
          <div key={i}>{m}</div>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <UrgentList rows={rows} records={byCase} role={role} />
          <NeedByWeek rows={rows} />
        </div>
        <div className="space-y-4">
          <PendingList records={byCase} role={role} tokens={tokens} />
          <RecentActivity entries={entries} />
        </div>
      </div>
    </div>
  )
}

export function DashboardPage() {
  const scan = useDashboardScan()
  const navigate = useNavigate()
  if (scan.status === 'loading') return <DashboardSkeleton />
  if (scan.status === 'error')
    return <ErrorState title="Chưa tải được danh mục hồ sơ" description={scan.message} onRetry={scan.retry} />
  if (scan.rows.length === 0)
    return <EmptyState icon={Inbox} title="Danh mục chưa có hồ sơ" description="Chạy quét 06:00 để tạo hàng đợi đầu tiên." actionLabel="Mở hàng đợi" onAction={() => navigate('/app/queue')} />
  return <Content rows={scan.rows} asof={scan.asof} />
}
