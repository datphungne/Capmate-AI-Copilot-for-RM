import type { PriorityCode } from '@/engine/types'
import type { ScanRow } from './dashboard-model'

/** Pure portfolio aggregations behind the dashboard visuals. No React, no store. */

export const PRIORITIES: readonly PriorityCode[] = ['P1', 'P2', 'P3']

export type PriorityCounts = Readonly<Record<PriorityCode, number>>

export interface SlackBucket {
  key: string
  label: string
  min: number
  max: number
  count: number
}

export interface IndustryPressure {
  industry: string
  need: number
  count: number
  p1: number
}

export interface RouteMix {
  advisory: number
  nonCredit: number
  doNotBorrow: number
}

export interface PortfolioStats {
  scanned: number
  active: readonly ScanRow[]
  needTotal: number
  needByPriority: PriorityCounts
  countByPriority: PriorityCounts
  p1Due7: number
  /** P1 cases due within 7 days, split by days left */
  p1Buckets: readonly SlackBucket[]
  /** free existing limits held by cases that need money, VND */
  freeLimitActive: number
  /** share of the total need the free limits could cover, 0..1 */
  limitCoverage: number
  casesWithFreeLimit: number
  industries: readonly IndustryPressure[]
  routes: RouteMix
}

const P1_BUCKETS: readonly Omit<SlackBucket, 'count'>[] = [
  { key: 'd0_2', label: '0–2 ngày', min: Number.NEGATIVE_INFINITY, max: 2 },
  { key: 'd3_5', label: '3–5 ngày', min: 3, max: 5 },
  { key: 'd6_7', label: '6–7 ngày', min: 6, max: 7 },
]

function emptyCounts(): Record<PriorityCode, number> {
  return { P1: 0, P2: 0, P3: 0 }
}

export function isActive(r: ScanRow): boolean {
  return r.priority !== null && r.need > 0
}

function industryPressure(active: readonly ScanRow[], limit: number): IndustryPressure[] {
  const map = new Map<string, IndustryPressure>()
  for (const r of active) {
    const cur = map.get(r.industry) ?? { industry: r.industry, need: 0, count: 0, p1: 0 }
    map.set(r.industry, { ...cur, need: cur.need + r.need, count: cur.count + 1, p1: cur.p1 + (r.priority === 'P1' ? 1 : 0) })
  }
  return [...map.values()].sort((a, b) => b.need - a.need).slice(0, limit)
}

export function buildPortfolioStats(rows: readonly ScanRow[]): PortfolioStats {
  const active = rows.filter(isActive)
  const needByPriority = emptyCounts()
  const countByPriority = emptyCounts()
  let freeLimitActive = 0
  let casesWithFreeLimit = 0
  for (const r of active) {
    if (r.priority === null) continue
    needByPriority[r.priority] += r.need
    countByPriority[r.priority] += 1
    if (r.freeLimit > 0) {
      freeLimitActive += r.freeLimit
      casesWithFreeLimit += 1
    }
  }
  const needTotal = active.reduce((s, r) => s + r.need, 0)
  const p1Soon = active.filter((r) => r.priority === 'P1' && r.slackDays !== null && r.slackDays <= 7)
  const p1Buckets = P1_BUCKETS.map((b) => ({ ...b, count: p1Soon.filter((r) => (r.slackDays ?? 99) >= b.min && (r.slackDays ?? 99) <= b.max).length }))
  // Each case can only use its own limit up to its own need, so coverage is capped per case.
  const coverable = active.reduce((s, r) => s + Math.min(r.freeLimit, r.need), 0)

  return {
    scanned: rows.length,
    active,
    needTotal,
    needByPriority,
    countByPriority,
    p1Due7: p1Soon.length,
    p1Buckets,
    freeLimitActive,
    limitCoverage: needTotal === 0 ? 0 : coverable / needTotal,
    casesWithFreeLimit,
    industries: industryPressure(active, 6),
    routes: {
      advisory: active.filter((r) => r.route === 'ADVISORY' && !r.doNotBorrow).length,
      nonCredit: active.filter((r) => r.route === 'NON_CREDIT_ONLY' && !r.doNotBorrow).length,
      doNotBorrow: active.filter((r) => r.doNotBorrow).length,
    },
  }
}

/** Points for the runway map: cases with a dated deadline, need > 0. */
export interface RunwayPoint {
  id: string
  token: string
  priority: PriorityCode
  route: ScanRow['route']
  slack: number
  need: number
  criticalDate: string
}

export const RUNWAY_MAX_DAYS = 30

export function runwayPoints(active: readonly ScanRow[]): { points: RunwayPoint[]; undated: number; beyond: number } {
  const points: RunwayPoint[] = []
  let undated = 0
  let beyond = 0
  for (const r of active) {
    if (r.slackDays === null || r.criticalDate === null || r.priority === null) {
      undated += 1
      continue
    }
    if (r.slackDays > RUNWAY_MAX_DAYS) {
      beyond += 1
      continue
    }
    points.push({ id: r.id, token: r.token, priority: r.priority, route: r.route, slack: Math.max(0, r.slackDays), need: r.need, criticalDate: r.criticalDate })
  }
  return { points, undated, beyond }
}
