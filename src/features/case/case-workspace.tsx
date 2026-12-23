import { ArrowLeft } from 'lucide-react'
import { useCallback, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { AdvisoryNotice } from '@/components/shared'
import { Button, EmptyState, ErrorState, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui'
import { analyzeCase, whatIf } from '@/engine/analyze'
import { registerCaseFacts } from '@/data/cases'
import { usePortfolio } from '@/hooks/usePortfolio'
import { useCaseStore } from '@/store/caseStore'
import { useConsentStore } from '@/store/consentStore'
import { useWhatIfStore } from '@/store/whatIfStore'
import { DiagnosisTab } from '@/features/case-analysis/diagnosis-tab'
import { ForecastTab } from '@/features/case-analysis/forecast-tab'
import { WhatIfTab } from '@/features/case-analysis/what-if-tab'
import { EvaluateTab } from '@/features/case-decision/evaluate-tab'
import { RecommendTab } from '@/features/case-decision/recommend-tab'
import { ApprovalTab } from '@/features/case-decision/approval-tab'
import { CaseContext, type CaseContextValue } from './case-context'
import { CaseHero } from './case-hero'
import { RmAssistant } from './rm-assistant'

const TABS = [
  { id: 'diagnosis', label: 'Hiểu tình hình' },
  { id: 'forecast', label: 'Dòng tiền 26 tuần' },
  { id: 'what-if', label: 'Thử tình huống' },
  { id: 'evaluate', label: 'So sánh phương án' },
  { id: 'recommend', label: 'Tư vấn & hồ sơ' },
  { id: 'approval', label: 'Chốt & gửi khách' },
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

const STICKY_OFFSET_PX = 64 // matches the sticky `top-16` header offset

/** After a tab switch, bring the tab bar to the top so the new content starts in view instead of below the hero. */
function useScrollTabsIntoView() {
  const ref = useRef<HTMLDivElement>(null)
  const reveal = useCallback(() => {
    const el = ref.current
    if (!el) return
    const top = el.getBoundingClientRect().top
    if (Math.abs(top - STICKY_OFFSET_PX) < 8) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: window.scrollY + top - STICKY_OFFSET_PX, behavior: reduce ? 'auto' : 'smooth' })
  }, [])
  return { ref, reveal }
}

/** Where the back link goes: the list the user came from (passed in location.state), else the queue. */
function useBackTarget(): { to: string; label: string } {
  const { state } = useLocation() as { state: { from?: unknown } | null }
  const from = typeof state?.from === 'string' ? state.from : null
  if (from && from.startsWith('/app/pipeline')) return { to: from, label: 'Tiến độ hồ sơ' }
  if (from && from.startsWith('/app/queue')) return { to: from, label: 'Danh sách ưu tiên' }
  return { to: '/app/queue', label: 'Danh sách ưu tiên' }
}

export function CaseWorkspace() {
  const { caseId = '' } = useParams()
  const back = useBackTarget()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const tabParam = params.get('tab')
  const tab: TabId = isTab(tabParam) ? tabParam : 'diagnosis'
  const portfolio = usePortfolio()
  const { ref: tabsRef, reveal: revealTabs } = useScrollTabsIntoView()
  // bumping this remounts the editor so it picks up a draft applied from the assistant
  const [draftRevision, setDraftRevision] = useState(0)
  const deltas = useWhatIfStore((s) => s.byCase[caseId])
  // select the stored record only: `get` builds a fresh default for unseen cases, which would re-render forever
  const stored = useCaseStore((s) => s.byCase[caseId])
  const record = useMemo(() => stored ?? useCaseStore.getState().get(caseId), [stored, caseId])
  const consentActive = useConsentStore((s) => s.canQuery(caseId))
  const consentRevoked = useConsentStore((s) => Object.values(s.byCase[caseId]?.scopes ?? {}).includes('REVOKED'))

  const sme = portfolio.status === 'ready' ? portfolio.data.smes.find((s) => s.id === caseId) : undefined
  const products = portfolio.status === 'ready' ? portfolio.data.prods : undefined
  const baseline = useMemo(() => (sme && products ? registerCaseFacts(analyzeCase(sme, { products })) : null), [sme, products])
  const analysis = useMemo(
    () => (sme && products && deltas ? registerCaseFacts(whatIf(sme, deltas, products)) : baseline),
    [sme, products, deltas, baseline],
  )

  if (portfolio.status === 'loading') return <WorkspaceSkeleton />
  if (portfolio.status === 'error')
    return <ErrorState title="Không tải được hồ sơ" description={portfolio.message} onRetry={portfolio.retry} />
  if (!sme || !baseline || !analysis)
    return (
      <EmptyState
        title={`Không tìm thấy hồ sơ ${caseId}`}
        description="Mã hồ sơ không có trong dữ liệu ngày 03/12/2026. Quay lại danh sách ưu tiên để chọn hồ sơ khác."
        actionLabel="Về danh sách ưu tiên"
        onAction={() => navigate(back.to)}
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

  return (
    <CaseContext.Provider value={ctx}>
      <div className="space-y-6">
        <Button asChild variant="link" className="px-0">
          <Link to={back.to}>
            <ArrowLeft aria-hidden className="size-4" /> {back.label}
          </Link>
        </Button>
        <CaseHero
          analysis={analysis}
          state={record.state}
          consentActive={consentActive}
          consentRevoked={consentRevoked}
          simulated={analysis !== baseline}
        />
        <AdvisoryNotice compact />

        <Tabs
          ref={tabsRef}
          value={tab}
          onValueChange={(v) => {
            setParams((p) => { p.set('tab', v); return p }, { replace: true })
            requestAnimationFrame(revealTabs)
          }}
        >
          <TabsList className="sticky top-16 z-20 w-full justify-start overflow-x-auto border border-border-subtle bg-surface-raised/95 shadow-sm backdrop-blur">
            {TABS.map((t, i) => (
              <TabsTrigger key={t.id} value={t.id} className="group gap-2">
                <span aria-hidden className="grid size-5 place-items-center rounded-full bg-surface-sunken font-mono text-2xs text-fg-muted group-data-[state=active]:bg-accent group-data-[state=active]:text-accent-fg">
                  {i + 1}
                </span>
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="diagnosis"><DiagnosisTab /></TabsContent>
          <TabsContent value="forecast"><ForecastTab /></TabsContent>
          <TabsContent value="what-if"><WhatIfTab /></TabsContent>
          <TabsContent value="evaluate"><EvaluateTab /></TabsContent>
          <TabsContent value="recommend"><RecommendTab /></TabsContent>
          <TabsContent value="approval"><ApprovalTab key={draftRevision} /></TabsContent>
        </Tabs>
        <RmAssistant
          key={caseId}
          onDraftApplied={() => {
            setDraftRevision((r) => r + 1)
            if (tab !== 'approval') setParams((p) => { p.set('tab', 'approval'); return p }, { replace: true })
            requestAnimationFrame(revealTabs)
          }}
        />
      </div>
    </CaseContext.Provider>
  )
}
