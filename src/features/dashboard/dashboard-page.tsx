import { Inbox } from 'lucide-react'
import { useMemo } from 'react'
import { useNavigate } from 'react-router'
import { AdvisoryNotice } from '@/components/shared'
import { EmptyState, ErrorState, Skeleton } from '@/components/ui'
import type { ScanScope } from '@/data/scan-scope'
import { fmtDate } from '@/engine/dates'
import { useProfile } from '@/features/settings/profile-store'
import { useAuthStore } from '@/store/authStore'
import { useAuditStore } from '@/store/auditStore'
import { useCaseStore } from '@/store/caseStore'
import { ClientBook } from './client-book'
import { DashboardHero } from './dashboard-hero'
import { KpiTile, aggFact } from './dashboard-kpis'
import { useDashboardScan, type ScanRow } from './dashboard-model'
import { PendingList, RecentActivity, UrgentList } from './dashboard-sections'
import { SmeRequestsPanel } from './sme-requests-panel'
import { buildPortfolioStats } from './dashboard-stats'
import { LifecyclePanel, RouteMixPanel } from './portfolio-panels'
import { RunwayMap } from './runway-map'

function givenName(full: string): string {
  const parts = full.trim().split(/\s+/)
  return parts[parts.length - 1] ?? full
}

function DashboardSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="Đang tải danh mục khách hàng" className="space-y-6">
      <Skeleton className="h-64 rounded-2xl" />
      <div className="grid gap-4 xl:grid-cols-3">
        <Skeleton className="h-96 rounded-card xl:col-span-2" />
        <Skeleton className="h-96 rounded-card" />
      </div>
    </div>
  )
}

interface ContentProps {
  rows: readonly ScanRow[]
  scope: ScanScope
  asof: string
}

function RiskKpis({ asof }: { asof: string }) {
  const entries = useAuditStore((s) => s.entries)
  const audit = useMemo(() => {
    const today = new Set([asof, new Date().toISOString().slice(0, 10)])
    const consent = entries.filter((e) => (e.action === 'CONSENT_GRANTED' || e.action === 'CONSENT_REVOKED') && today.has(e.ts.slice(0, 10))).length
    const blocked = entries.filter((e) => e.action === 'WORDING_BLOCKED').length
    const edited = new Set(entries.filter((e) => e.action === 'RM_EDIT' && e.caseId).map((e) => e.caseId)).size
    const drafted = new Set(entries.filter((e) => e.action === 'DRAFT_GENERATED' && e.caseId).map((e) => e.caseId)).size
    return { consent, blocked, edited, drafted }
  }, [entries, asof])
  const editRate = audit.drafted === 0 ? null : Math.min(100, Math.round((audit.edited / audit.drafted) * 100))
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <KpiTile
        label="Tỷ lệ RM chỉnh bản nháp"
        value={editRate === null ? '—' : editRate}
        unit={editRate === null ? undefined : '%'}
        footnote={editRate === null ? 'Chưa có bản nháp nào' : `${audit.edited}/${audit.drafted} hồ sơ có bản nháp. Chỉ để giám sát, không dùng để đánh giá RM.`}
        fact={aggFact('edit_rate', 'Tỷ lệ hồ sơ có RM chỉnh bản nháp', editRate ?? 0, 'hồ sơ có RM_EDIT / hồ sơ có DRAFT_GENERATED', '%')}
      />
      <KpiTile label="Cụm từ cấm bị chặn" value={audit.blocked} unit="lần" to="/app/audit" footnote="Bản nháp bị giữ lại trước khi gửi khách." fact={aggFact('blocked_wording', 'Số lần chặn cụm từ cấm', audit.blocked, 'đếm WORDING_BLOCKED trong nhật ký')} />
      <KpiTile label="Thay đổi đồng ý hôm nay" value={audit.consent} unit="lượt" to="/app/audit" footnote={`Ngày ${fmtDate(asof)}`} fact={aggFact('consent_today', 'Lượt cấp hoặc khách ngừng chia sẻ trong ngày', audit.consent, 'đếm CONSENT_GRANTED + CONSENT_REVOKED trong nhật ký')} />
    </div>
  )
}

function Content({ rows, scope, asof }: ContentProps) {
  const { book, waiting } = scope
  const profile = useProfile()
  const role = useAuthStore((s) => s.role)
  const byCase = useCaseStore((s) => s.byCase)
  const intakes = useCaseStore((s) => s.intakes)
  const entries = useAuditStore((s) => s.entries)

  const risk = role === 'risk'
  // Risk oversees everything the scan covers; RM and credit staff work on the RM's own book.
  const mine = useMemo(() => (risk ? rows : rows.filter((r) => book.has(r.id))), [rows, book, risk])
  const stats = useMemo(() => buildPortfolioStats(mine), [mine])
  const records = useMemo(() => Object.fromEntries(Object.entries(byCase).filter(([id]) => risk || book.has(id) || id in intakes)), [byCase, book, intakes, risk])

  if (!role || !profile) return null
  const tokens: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(intakes).map(([id, i]) => [id, i.businessToken]))
  const credit = role === 'credit'

  return (
    <div className="space-y-6">
      <DashboardHero
        name={givenName(profile.name)}
        branch={profile.branch}
        asof={asof}
        stats={stats}
        clients={risk ? rows.length + waiting.length : book.size}
        waiting={waiting.length}
        scope={scope}
        hkdCount={mine.filter((r) => r.hkd).length + waiting.filter((s) => s.hkd === 1).length}
        credit={credit}
      />
      <AdvisoryNotice compact />
      {risk ? <RiskKpis asof={asof} /> : null}
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="min-w-0 space-y-4 xl:col-span-2">
          <UrgentList rows={mine} records={records} role={role} />
          <RunwayMap active={stats.active} />
        </div>
        <div className="min-w-0 space-y-4">
          {!credit ? <SmeRequestsPanel book={book} /> : null}
          <PendingList records={records} role={role} tokens={tokens} />
          <RouteMixPanel stats={stats} />
          <LifecyclePanel records={records} />
        </div>
      </div>
      <ClientBook rows={mine} waiting={waiting} records={records} />
      <RecentActivity entries={entries.filter((e) => risk || !e.caseId || book.has(e.caseId) || e.caseId in intakes)} limit={6} />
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
    return <EmptyState icon={Inbox} title="Danh mục chưa có hồ sơ" description="Chạy quét 06:00 để tạo danh sách ưu tiên đầu tiên." actionLabel="Mở danh sách ưu tiên" onAction={() => navigate('/app/queue')} />
  return <Content rows={scan.rows} scope={scan.scope} asof={scan.asof} />
}
