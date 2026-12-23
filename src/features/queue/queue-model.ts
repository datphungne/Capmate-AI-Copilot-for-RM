import { businessName } from '@/data/business-names'
import type { Sme } from '@/data/types'
import { businessToken } from '@/data/cases'
import { quickTriage } from '@/engine/analyze'
import type { Fact, PriorityCode, TriggerCode } from '@/engine/types'

export interface QueueRow {
  id: string
  token: string
  industry: string
  scope: 'm' | 'v'
  hkd: boolean
  priority: PriorityCode | null
  triggers: readonly TriggerCode[]
  /** CIC 3-5 or overdue: routed to non-credit levers, low priority */
  nonCredit: boolean
  need: number
  slackDays: number | null
  firstNegWeek: number | null
  criticalDate: string | null
  minB: number
  needFact: Fact
  slackFact: Fact | null
}

export interface ScanResult {
  rows: readonly QueueRow[]
  ms: number
}

function toRow(sme: Sme): QueueRow {
  const { forecast, triage } = quickTriage(sme)
  const needFact: Fact = {
    id: forecast.factIds.N,
    value: forecast.N,
    unit: 'VND',
    label: 'Số vốn cần',
    source: 'Tier A',
    formula: 'N = max(0, S − min B(k))',
  }
  const slackFact: Fact | null =
    forecast.slackDays === null
      ? null
      : {
          id: forecast.factIds.slack,
          value: forecast.slackDays,
          unit: 'days',
          label: 'Số ngày còn lại đến hạn trả',
          source: 'Tier A',
          formula: 'slack = hạn trả − ngày dữ liệu',
        }
  return {
    id: sme.id,
    token: businessToken(sme.id),
    industry: sme.in,
    scope: sme.sc,
    hkd: sme.hkd === 1,
    priority: triage.priority,
    triggers: triage.triggers.map((t) => t.code),
    nonCredit: triage.route === 'NON_CREDIT_ONLY' || triage.queue === 'LOW_PRIORITY',
    need: forecast.N,
    slackDays: forecast.slackDays,
    firstNegWeek: forecast.firstNegWeek,
    criticalDate: forecast.criticalDate,
    minB: forecast.minB,
    needFact,
    slackFact,
  }
}

/** Run the 06:00 triage. Pass `scanScope().allowed`: clients without consent must never reach it (H1). */
export function runScan(smes: readonly Sme[]): ScanResult {
  const t0 = performance.now()
  const rows = smes.map(toRow)
  return { rows, ms: Math.round(performance.now() - t0) }
}

export type SortKey = 'priority' | 'slack' | 'need' | 'firstNeg'
export type PriorityFilter = 'all' | PriorityCode | 'none'
export type ScopeFilter = 'all' | 'm' | 'v'
export type SegmentFilter = 'all' | 'hkd' | 'sme'

export interface QueueFilters {
  search: string
  priority: PriorityFilter
  scope: ScopeFilter
  segment: SegmentFilter
  triggers: readonly TriggerCode[]
  nonCreditOnly: boolean
  sort: SortKey
  /** 'mine' = only this RM's book of clients; 'all' = everything the scan covers */
  book: BookFilter
}

export type BookFilter = 'mine' | 'all'

export const INITIAL_FILTERS: QueueFilters = {
  search: '',
  priority: 'all',
  scope: 'all',
  segment: 'all',
  triggers: [],
  nonCreditOnly: false,
  sort: 'priority',
  book: 'mine',
}

/** Drill-down links from the dashboard: `?priority=P1&sort=slack&noncredit=1`. Unknown values are ignored. */
export function filtersFromParams(params: URLSearchParams): QueueFilters {
  const priority = params.get('priority')
  const sort = params.get('sort')
  return {
    ...INITIAL_FILTERS,
    priority: priority === 'P1' || priority === 'P2' || priority === 'P3' ? priority : INITIAL_FILTERS.priority,
    sort: sort === 'slack' || sort === 'need' || sort === 'firstNeg' ? sort : INITIAL_FILTERS.sort,
    nonCreditOnly: params.get('noncredit') === '1',
    book: params.get('book') === 'all' ? 'all' : 'mine',
  }
}

export const TRIGGER_CODES: readonly TriggerCode[] = ['T01', 'T02', 'T03', 'T04', 'T05', 'T06', 'T07', 'T08']

export function isDefaultFilters(f: QueueFilters): boolean {
  return (
    f.search === '' &&
    f.priority === 'all' &&
    f.scope === 'all' &&
    f.segment === 'all' &&
    f.triggers.length === 0 &&
    !f.nonCreditOnly
  )
}

const PRIORITY_RANK: Record<PriorityCode, number> = { P1: 0, P2: 1, P3: 2 }
const rank = (p: PriorityCode | null): number => (p === null ? 3 : PRIORITY_RANK[p])
const nullLast = (n: number | null): number => (n === null ? Number.POSITIVE_INFINITY : n)

function compare(a: QueueRow, b: QueueRow, sort: SortKey): number {
  const byPriority = rank(a.priority) - rank(b.priority)
  const bySlack = nullLast(a.slackDays) - nullLast(b.slackDays)
  const byNeed = b.need - a.need
  const byWeek = nullLast(a.firstNegWeek) - nullLast(b.firstNegWeek)
  const chain: Record<SortKey, number[]> = {
    priority: [byPriority, bySlack, byNeed],
    slack: [bySlack, byPriority, byNeed],
    need: [byNeed, byPriority, bySlack],
    firstNeg: [byWeek, byPriority, byNeed],
  }
  for (const d of chain[sort]) {
    if (d !== 0 && !Number.isNaN(d)) return d
  }
  return a.id.localeCompare(b.id)
}

export function applyFilters(rows: readonly QueueRow[], f: QueueFilters, book?: ReadonlySet<string>): QueueRow[] {
  const q = f.search.trim().toLowerCase()
  const out = rows.filter((r) => {
    if (f.book === 'mine' && book && !book.has(r.id)) return false
    if (q && !(r.id.toLowerCase().includes(q) || r.token.toLowerCase().includes(q) || businessName(r.id).toLowerCase().includes(q) || r.industry.toLowerCase().includes(q))) return false
    if (f.priority === 'none' ? r.priority !== null : f.priority !== 'all' && r.priority !== f.priority) return false
    if (f.scope !== 'all' && r.scope !== f.scope) return false
    if (f.segment === 'hkd' && !r.hkd) return false
    if (f.segment === 'sme' && r.hkd) return false
    if (f.triggers.length > 0 && !f.triggers.some((t) => r.triggers.includes(t))) return false
    if (f.nonCreditOnly && !r.nonCredit) return false
    return true
  })
  return out.sort((a, b) => compare(a, b, f.sort))
}
