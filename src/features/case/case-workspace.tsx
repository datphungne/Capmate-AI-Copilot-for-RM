import { ArrowLeft } from 'lucide-react'
import { useMemo } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { AdvisoryNotice } from '@/components/shared'
import { Badge, Button, EmptyState, ErrorState, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui'
import { businessToken, isDemoCase, CASES } from '@/data/cases'
import { analyzeCase, whatIf } from '@/engine/analyze'
import { usePortfolio } from '@/hooks/usePortfolio'
import { CASE_STATE_LABELS, useCaseStore } from '@/store/caseStore'
import { useConsentStore } from '@/store/consentStore'
import { useWhatIfStore } from '@/store/whatIfStore'
import { DiagnosisTab } from '@/features/case-analysis/diagnosis-tab'
import { ForecastTab } from '@/features/case-analysis/forecast-tab'
import { WhatIfTab } from '@/features/case-analysis/what-if-tab'
import { EvaluateTab } from '@/features/case-decision/evaluate-tab'
import { RecommendTab } from '@/features/case-decision/recommend-tab'
import { ApprovalTab } from '@/features/case-decision/approval-tab'
import { CaseContext, type CaseContextValue } from './case-context'

const TABS = [
  { id: 'diagnosis', label: 'Chẩn đoán 3D' },
  { id: 'forecast', label: 'Dự báo 26 tuần' },
  { id: 'what-if', label: 'What-If' },
  { id: 'evaluate', label: 'Đánh giá phương án' },
  { id: 'recommend', label: 'Khuyến nghị & Circular 39' },
  { id: 'approval', label: 'Cổng duyệt RM' },
] as const
type TabId = (typeof TABS)[number]['id']

function isTab(v: string | null): v is TabId {
  return TABS.some((t) => t.id === v)
}

function WorkspaceSkeleton() {
  return (
    <div aria-busy="true" aria-label="Đang tải hồ sơ" className="space-y-6">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-12 w-2/3" />
      <Skeleton className="h-10 w-full max-w-3xl" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-28" />
        ))}
      </div>
      <Skeleton className="h-80" />
    </div>
  )
}

export function CaseWorkspace() {
  const { caseId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const tabParam = params.get('tab')
  const tab: TabId = isTab(tabParam) ? tabParam : 'diagnosis'
  const portfolio = usePortfolio()
  const deltas = useWhatIfStore((s) => s.byCase[caseId])
  const record = useCaseStore((s) => s.get(caseId))
  const consentActive = useConsentStore((s) => s.canQuery(caseId))

  const sme = portfolio.status === 'ready' ? portfolio.data.smes.find((s) => s.id === caseId) : undefined
  const products = portfolio.status === 'ready' ? portfolio.data.prods : undefined
  const baseline = useMemo(() => (sme && products ? analyzeCase(sme, { products }) : null), [sme, products])
  const analysis = useMemo(
    () => (sme && products && deltas ? whatIf(sme, deltas, products) : baseline),
    [sme, products, deltas, baseline],
  )

  if (portfolio.status === 'loading') return <WorkspaceSkeleton />
  if (portfolio.status === 'error')
    return <ErrorState title="Không tải được hồ sơ" description={portfolio.message} onRetry={portfolio.retry} />
  if (!sme || !baseline || !analysis)
    return (
      <EmptyState
        title={`Không tìm thấy hồ sơ ${caseId}`}
        description="Mã hồ sơ không có trong snapshot 03/12/2026. Quay lại hàng đợi để chọn hồ sơ khác."
        actionLabel="Về hàng đợi"
        onAction={() => window.history.back()}
      />
    )

  const ctx: CaseContextValue = {
    caseId,
    sme,
    portfolio: portfolio.data,
    baseline,
    analysis,
    simulated: analysis !== baseline,
  }
  const demo = isDemoCase(caseId) ? CASES[caseId] : null

  return (
    <CaseContext.Provider value={ctx}>
      <div className="space-y-6">
        <Button asChild variant="link" className="px-0">
          <Link to="/">
            <ArrowLeft aria-hidden className="size-4" /> Hàng đợi 06:00
          </Link>
        </Button>
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant={sme.sc === 'v' ? 'secondary' : 'outline'}>
                Mode: {sme.sc === 'v' ? 'VPBank RM' : 'Market Neutral'}
              </Badge>
              <Badge variant={analysis.triage.priority === 'P1' ? 'p1' : analysis.triage.priority === 'P2' ? 'p2' : 'p3'}>
                {analysis.triage.priority}
              </Badge>
              <Badge variant="neutral">{CASE_STATE_LABELS[record.state]}</Badge>
              {!consentActive && <Badge variant="danger">Consent đã thu hồi</Badge>}
            </div>
            <h1 className="font-display text-4xl leading-tight md:text-5xl">
              {businessToken(caseId)} <span className="text-fg-muted">· {caseId}</span>
            </h1>
            <p className="text-fg-muted">{demo ? demo.segment : `${sme.in} · ${sme.yr} năm hoạt động`}</p>
          </div>
          <AdvisoryNotice compact className="lg:max-w-sm" />
        </header>

        <Tabs value={tab} onValueChange={(v) => setParams((p) => { p.set('tab', v); return p }, { replace: true })}>
          <TabsList className="w-full justify-start overflow-x-auto">
            {TABS.map((t) => (
              <TabsTrigger key={t.id} value={t.id}>
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="diagnosis"><DiagnosisTab /></TabsContent>
          <TabsContent value="forecast"><ForecastTab /></TabsContent>
          <TabsContent value="what-if"><WhatIfTab /></TabsContent>
          <TabsContent value="evaluate"><EvaluateTab /></TabsContent>
          <TabsContent value="recommend"><RecommendTab /></TabsContent>
          <TabsContent value="approval"><ApprovalTab /></TabsContent>
        </Tabs>
      </div>
    </CaseContext.Provider>
  )
}
