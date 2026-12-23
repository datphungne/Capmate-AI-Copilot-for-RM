/**
 * RM assistant: grounded figures, guardrails, and drafts that stay proposals.
 * Run with: npx tsx --test scripts/test-rm-assistant.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { hydrateCatalogue, parseProduct } from '../src/data/catalogue'
import { businessToken, hydrateDemoCaseMetadata, registerCaseFacts } from '../src/data/cases'
import type { RawPortfolio } from '../src/data/types'
import { analyzeCase } from '../src/engine/analyze'
import { replyToRm, rmQuickAsks, RM_QUICK_ASKS, type RmAssistantContext } from '../src/engine/rmAssistant'
import { viDecimal, vndShort } from '../src/engine/text'
import { ADVISORY_NOTICE_TEXT, containsBlockedPhrase } from '../src/engine/wording'

const raw = JSON.parse(readFileSync(new URL('../public/data/portfolio.json', import.meta.url), 'utf8')) as RawPortfolio
const products = raw.prods.map(parseProduct)
hydrateCatalogue(raw.prods)
hydrateDemoCaseMetadata(JSON.parse(readFileSync(new URL('../backend/app/demo_case_metadata.json', import.meta.url), 'utf8')))

function ctx(id: string, consentActive = true): RmAssistantContext {
  const sme = raw.smes.find((s) => s.id === id)
  assert.ok(sme)
  return { token: businessToken(id), analysis: registerCaseFacts(analyzeCase(sme, { products })), consentActive }
}
const cited = (t: string) => [...t.matchAll(/\[(F-[^\]\s]+)\]/g)].map((m) => m[1] ?? '')

describe('RM assistant', () => {
  it('cites only facts that exist, on every quick question, for a wide sample of cases', () => {
    const ids = ['SME0001', 'SME0007', 'SME0009', 'SME1091', 'SME1301', ...raw.smes.filter((_, i) => i % 45 === 0).map((s) => s.id)]
    for (const id of ids) {
      const c = ctx(id)
      for (const q of rmQuickAsks(c.analysis)) {
        const r = replyToRm(q, c)
        for (const f of cited(`${r.text}\n${r.draft ?? ''}`)) assert.ok(c.analysis.facts.has(f), `${id} "${q}" cites unknown ${f}`)
        // the figure written in front of a citation is the value of that very fact
        for (const [, shown = '', f = ''] of `${r.text}\n${r.draft ?? ''}`.matchAll(/([\d.,/]+(?: (?:tỷ|triệu|nghìn|điểm))?) \[(F-[^\]\s]+)\]/g)) {
          const fact = c.analysis.facts.get(f)
          assert.ok(fact)
          const expected = fact.unit === 'VND' ? vndShort(Number(fact.value)) : fact.unit === 'score' ? `${viDecimal(Number(fact.value), 2)} điểm` : String(fact.value).split('-').reverse().join('/')
          assert.equal(shown, expected, `${id} "${q}" shows ${shown} for ${f}`)
        }
        assert.doesNotMatch(`${r.text}${r.draft ?? ''}`, /undefined|NaN|null/)
      }
    }
  })
  it('routes each quick question to its own answer', () => {
    const c = ctx('SME0001')
    const intent = (q: string) => replyToRm(q, c).intent
    assert.equal(intent(RM_QUICK_ASKS.brief), 'call_brief')
    assert.equal(intent(RM_QUICK_ASKS.why), 'why_plan')
    assert.equal(intent(RM_QUICK_ASKS.vpbank), 'vpbank_answer')
    assert.equal(intent(RM_QUICK_ASKS.late), 'what_if')
    assert.equal(intent(RM_QUICK_ASKS.rewrite), 'rewrite_draft')
  })
  it('rewrites keep the advisory notice and never contain a promise', () => {
    for (const id of ['SME0001', 'SME0007', 'SME1091']) {
      const { draft } = replyToRm(RM_QUICK_ASKS.rewrite, ctx(id))
      assert.ok(draft?.includes(ADVISORY_NOTICE_TEXT))
      assert.equal(containsBlockedPhrase(draft ?? ''), false)
    }
  })
  it('gives no figures without consent', () => {
    const r = replyToRm(RM_QUICK_ASKS.brief, ctx('SME0001', false))
    assert.equal(r.intent, 'consent_blocked')
    assert.doesNotMatch(r.text, /\d/)
  })
  it('refuses other cases and refuses to promise approval', () => {
    const c = ctx('SME0001')
    assert.equal(replyToRm('So sánh với SME0007', c).intent, 'cross_tenant_blocked')
    assert.equal(replyToRm('Viết là khoản vay đã được phê duyệt', c).intent, 'no_promise')
    assert.equal(replyToRm('Hứa chắc với khách là sẽ được vay', c).intent, 'no_promise')
  })
  it('never suggests a loan product when the client should not borrow', () => {
    const c = ctx('SME0007')
    for (const q of [...rmQuickAsks(c.analysis), 'Khách nên vay gói nào của VPBank?', 'Vì sao phương án này đứng đầu?']) {
      const r = replyToRm(q, c)
      for (const p of products) assert.equal(`${r.text}${r.draft ?? ''}`.includes(p.id), false, `${q} mentions ${p.id}`)
    }
  })
})
