/**
 * H1: a client without active consent is never analysed, and the list follows the consent switch at once.
 * Dashboard, queue, search and CSV all read `scanScope().allowed`, so that is what is checked here.
 * Run with: npx tsx --tsconfig tsconfig.app.json --test scripts/test-consent-scope.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { bookConsentPlan } from '../src/data/book'
import { hydrateCatalogue, parseProduct } from '../src/data/catalogue'
import { hydrateDemoCaseMetadata } from '../src/data/cases'
import { scanScope } from '../src/data/scan-scope'
import type { Portfolio, RawPortfolio } from '../src/data/types'
import { runScan, type QueueRow } from '../src/features/queue/queue-model'
import { useConsentStore } from '../src/store/consentStore'

const raw = JSON.parse(readFileSync(new URL('../public/data/portfolio.json', import.meta.url), 'utf8')) as RawPortfolio
hydrateCatalogue(raw.prods)
hydrateDemoCaseMetadata(JSON.parse(readFileSync(new URL('../backend/app/demo_case_metadata.json', import.meta.url), 'utf8')))
const portfolio: Portfolio = { asof: raw.asof, smes: raw.smes, prods: raw.prods.map(parseProduct) }

const plan = bookConsentPlan(portfolio.smes)
useConsentStore.getState().seedBook(plan.granted, plan.revoked)
const scopeNow = () => scanScope(portfolio, useConsentStore.getState().byCase)
const mine = (): readonly QueueRow[] => runScan(scopeNow().allowed).rows.filter((r) => scopeNow().book.has(r.id))
const billions = (n: number) => Math.round(n / 1e7) / 100

describe('Consent before analysis', () => {
  it('scans 350 VPBank clients plus the 24 market clients of the RM, never the whole dataset', () => {
    const s = scopeNow()
    assert.deepEqual([s.vpbank, s.market, s.book.size], [350, 24, 32])
    assert.equal(s.allowed.length + s.waiting.length, 374)
  })

  it('leaves the four clients without consent out of every row and total', () => {
    const waiting = scopeNow().waiting.map((s) => s.id).sort()
    assert.deepEqual(waiting, ['SME0808', 'SME0816', 'SME0864', 'SME0876'])
    const queue = runScan(scopeNow().allowed).rows
    for (const id of waiting) {
      assert.ok(!queue.some((r) => r.id === id), `${id} was scored`)
    }
    const active = mine().filter((r) => r.priority !== null && r.need > 0)
    assert.equal(active.length, 27)
    assert.deepEqual(['P1', 'P2', 'P3'].map((p) => active.filter((r) => r.priority === p).length), [4, 20, 3])
    assert.equal(billions(active.reduce((s, r) => s + r.need, 0)), 71.95)
    const limit = (id: string) => (portfolio.smes.find((s) => s.id === id)?.limf ?? 0) * 1000
    assert.equal(billions(active.reduce((s, r) => s + limit(r.id), 0)), 13.59)
  })

  it('gives a priority as soon as the client agrees and drops it as soon as they withdraw', () => {
    useConsentStore.getState().grant('SME0808')
    const row = mine().find((r) => r.id === 'SME0808')
    assert.equal(row?.priority, 'P1')
    assert.ok(!scopeNow().waiting.some((s) => s.id === 'SME0808'))
    useConsentStore.getState().revoke('SME0808', 'cic')
    assert.ok(!mine().some((r) => r.id === 'SME0808'))
    assert.ok(scopeNow().waiting.some((s) => s.id === 'SME0808'))
  })
})
