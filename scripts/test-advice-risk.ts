/**
 * Two things an RM must not miss: a non-credit client is never labelled "not urgent",
 * and a late payer raises the need next to the suggested loan without changing the loan.
 * Run with: npx tsx --tsconfig tsconfig.app.json --test scripts/test-advice-risk.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { statusMeta } from '../src/components/shared/status-badge'
import { hydrateCatalogue } from '../src/data/catalogue'
import { hydrateDemoCaseMetadata, registerCaseFacts } from '../src/data/cases'
import type { RawPortfolio } from '../src/data/types'
import { analyzeCase, type CaseAnalysis } from '../src/engine'
import { clientRisks } from '../src/features/case-decision/client-risks'
import { lateRisk, lateScenario } from '../src/features/cash-history/late-scenario'

const raw = JSON.parse(readFileSync(new URL('../public/data/portfolio.json', import.meta.url), 'utf8')) as RawPortfolio
hydrateCatalogue(raw.prods)
hydrateDemoCaseMetadata(JSON.parse(readFileSync(new URL('../backend/app/demo_case_metadata.json', import.meta.url), 'utf8')))

function analysis(id: string): CaseAnalysis {
  const sme = raw.smes.find((s) => s.id === id)
  assert.ok(sme, `${id} missing`)
  return analyzeCase(sme)
}
const badge = (a: CaseAnalysis) => {
  assert.ok(a.triage.priority)
  return statusMeta({ kind: 'priority', value: a.triage.priority, route: a.triage.route }).label
}

describe('Priority badge of clients who only get non-credit advice', () => {
  it('keeps SME0659 in P3 but does not call a two-day deadline "not urgent"', () => {
    const a = analysis('SME0659')
    assert.deepEqual([a.forecast.slackDays, a.triage.priority, a.triage.route], [2, 'P3', 'NON_CREDIT_ONLY'])
    assert.equal(badge(a), 'Tư vấn không vay')
  })

  it('uses that label for all 76 CIC 3-5 or overdue profiles and for nobody else', () => {
    let count = 0
    for (const sme of raw.smes) {
      const a = analyzeCase(sme)
      if (!a.triage.priority) continue
      const special = badge(a) === 'Tư vấn không vay'
      assert.equal(special, sme.cic >= 3 || sme.odu === 1, sme.id)
      if (special) count++
    }
    assert.equal(count, 76)
  })
})

describe('Late-payment risk in the advice', () => {
  it('shows VND 8,000,388,000 for SME1091 and leaves the suggested loan at N', () => {
    const a = analysis('SME1091')
    const before = a.headline?.totalQ
    const risk = lateRisk(a, lateScenario(a))
    assert.equal(risk?.value, 8_000_388_000)
    assert.equal(risk?.id, 'F-SME1091-N-LATE2W')
    assert.equal(a.headline?.totalQ, before)
    assert.equal(before, 4_034_748_000)
  })

  it('stays silent when no loan is suggested or the need rises by 10% or less', () => {
    const locked = analysis('SME0007')
    assert.equal(lateRisk(locked, lateScenario(locked)), null)
    const a = analysis('SME1091')
    const rise = (x: number) => ({ ...a, forecast: { ...a.forecast, N: a.forecast.N * x } })
    assert.equal(lateRisk(a, rise(1.1)), null)
    assert.ok(lateRisk(a, rise(1.11)))
  })
})

describe('Client-level risks in the advice', () => {
  it('names CIC group 2 and VND 5,129,000,000 of overdue receivables for SME1091 without changing the advice', () => {
    const a = registerCaseFacts(analysis('SME1091'))
    const risks = clientRisks(a)
    assert.deepEqual(risks.map((r) => r.id), ['cic', 'overdue-ar'])
    assert.equal(risks[1]?.fact?.value, 5_129_000_000)
    assert.equal(a.headline?.totalQ, 4_034_748_000)
  })

  it('stays silent for a CIC group 1 client with no overdue receivables on file', () => {
    const a = registerCaseFacts(analysis('SME0001'))
    assert.equal(a.sme.cic, 1)
    assert.deepEqual(clientRisks(a), [])
  })
})
