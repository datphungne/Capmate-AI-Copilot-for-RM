/**
 * Actual cash history (12 months of statements) and the forecast reality check.
 * Run with: npx tsx --test scripts/test-cash-history.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import type { RawPortfolio } from '../src/data/types'
import { buildCashHistory, checkForecast, monthLabel, type RawCashHistoryFile } from '../src/engine/cashHistory'

const read = <T>(name: string): T => JSON.parse(readFileSync(new URL(`../public/data/${name}`, import.meta.url), 'utf8')) as T
const file = read<RawCashHistoryFile>('cash-history.json')
const portfolio = read<RawPortfolio>('portfolio.json')

describe('cash history', () => {
  it('covers every profile and ends at the cash balance the forecast starts from', () => {
    for (const sme of portfolio.smes) {
      const raw = file.smes[sme.id]
      assert.ok(raw, `${sme.id} has no history`)
      assert.ok(Math.abs(raw.close - sme.cash) <= 1, `${sme.id} balance differs from the forecast opening cash`)
      const end = raw.open + raw.in.reduce((a, b) => a + b, 0) - raw.out.reduce((a, b) => a + b, 0) + raw.recent[0] - raw.recent[1]
      assert.ok(Math.abs(end - raw.close) <= 20, `${sme.id} does not reconcile`)
    }
  })

  it('rebuilds the SME1091 months in VND', () => {
    const h = buildCashHistory(file, 'SME1091')
    assert.ok(h)
    assert.equal(h.months.length, 12)
    const last = h.months[11]
    assert.deepEqual([last?.month, last?.in, last?.out], ['2026-11', 4_420_685_000, 8_293_703_000])
    assert.ok(Math.abs((last?.balance ?? 0) - 1_722_765_000) < 20_000)
    assert.equal(h.costs[0]?.group, 'supplier')
    assert.ok(Math.abs(h.costs.reduce((a, c) => a + c.share, 0) - 1) < 1e-9)
  })

  it('returns null for an unknown profile instead of inventing a history', () => {
    assert.equal(buildCashHistory(file, 'SME9999'), null)
  })

  it('carries no counterparty name or account number', () => {
    assert.deepEqual(Object.keys(file).sort(), ['groups', 'months', 'smes'])
    for (const raw of Object.values(file.smes)) assert.deepEqual(Object.keys(raw).sort(), ['close', 'groups', 'in', 'open', 'out', 'recent'])
  })

  it('says when the forecast expects more than the client has been collecting', () => {
    const h = buildCashHistory(file, 'SME1091')
    const sme = portfolio.smes.find((s) => s.id === 'SME1091')
    assert.ok(h && sme)
    assert.equal(checkForecast(h, sme).verdict, 'higher')
    const flat = { ...sme, in26: new Array<number>(26).fill((checkForecast(h, sme).actualMonthly / 1000) * (12 / 52)) }
    assert.equal(checkForecast(h, flat).verdict, 'similar')
    assert.equal(checkForecast(h, { ...sme, in26: new Array<number>(26).fill(0) }).verdict, 'lower')
  })

  it('labels months for people', () => assert.equal(monthLabel('2026-01'), '1/2026'))
})
