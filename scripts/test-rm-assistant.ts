/**
 * RM assistant: grounded figures, guardrails, and drafts that stay proposals.
 * Run with: npx tsx --test scripts/test-rm-assistant.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { hydrateCatalogue, parseProduct } from '../src/data/catalogue'
import { businessToken, hydrateDemoCaseMetadata, nonCreditLevers, registerCaseFacts } from '../src/data/cases'
import { buildDraft } from '../src/data/draft'
import type { RawPortfolio } from '../src/data/types'
import { analyzeCase } from '../src/engine/analyze'
import { replyToRm, rmQuickAsks, RM_QUICK_ASKS, type RmAssistantContext } from '../src/engine/rmAssistant'
import { viDecimal, vndShort } from '../src/engine/text'
import { repaymentInflow } from '../src/engine/repaymentInflow'
import { turnaroundPlan } from '../src/engine/turnaround'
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
  it('names the forecast inflow behind SME0009 and keeps it conditional', () => {
    const c = ctx('SME0009')
    const a = c.analysis
    assert.equal(a.decision, 'CONDITIONAL')
    assert.equal(a.facts.get('F-SME0009-REPAY-INFLOW')?.value, 7_175_052_000)
    const said = 'khoản thu 7,18 tỷ [F-SME0009-REPAY-INFLOW] trong tuần 22–28/04/2027 theo dự báo'
    const draft = buildDraft(a)
    assert.ok(draft.text.includes(said) && draft.text.includes('chưa gắn với hoá đơn hay hợp đồng nào'))
    assert.ok((replyToRm(RM_QUICK_ASKS.rewrite, c).draft ?? '').includes(said))
    for (const f of draft.factIds) assert.ok(a.facts.has(f), `unknown ${f}`)
    // the amounts typed into the curated drafts are the engine's amounts
    assert.equal(a.facts.get('F-SME0009-HEAD-QNET')?.value, 5_096_731_000)
    assert.equal(a.facts.get('F-SME0009-P-MB-WC-DISB')?.value, 10)
    assert.equal(a.facts.get('F-SME0009-P-VPB-REV-DISB')?.value, 8)
    assert.equal(a.facts.get('F-SME0009-CRIT')?.value, '2026-12-25')
    // a dated contract always wins over a forecast week
    assert.equal(repaymentInflow(ctx('SME0001').analysis), null)
  })

  it('tells a loss-making client what the levers leave open and what cannot wait, with no loan product', () => {
    const { analysis: a } = ctx('SME0007')
    const plan = turnaroundPlan(a)
    assert.ok(plan?.gap && plan.urgent)
    // loss 9.90 pp minus 4 + 3 pp, on 27,816,896,000 of yearly revenue
    assert.equal(a.facts.get('F-SME0007-LEVER-GAP')?.value, 67_224_165)
    assert.ok(plan.gap.text.includes('còn hụt 2,9 điểm phần trăm, khoảng 67 triệu mỗi tháng'))
    assert.equal(plan.urgent.title, 'Việc cần làm ngay trước tuần 24–30/12')
    assert.equal(a.facts.get('F-SME0007-URGENT-DEFER')?.value, 416_551_000)
    assert.equal(a.facts.get('F-SME0007-URGENT-COLLECT')?.value, 192_864_000)
    assert.equal(nonCreditLevers(a.sme).length, 3)
    const draft = buildDraft(a)
    for (const text of [draft.text, replyToRm(RM_QUICK_ASKS.rewrite, ctx('SME0007')).draft ?? '', replyToRm(RM_QUICK_ASKS.levers, ctx('SME0007')).text]) {
      assert.ok(text.includes('còn hụt 2,9 điểm phần trăm'))
      assert.ok(text.includes('416.551.000 ₫ [F-SME0007-URGENT-DEFER] đến hạn 24/12/2026'))
      assert.ok(text.includes('không làm giảm lỗ'))
      assert.doesNotMatch(text.replace(/\[F-[^\]]+\]/g, ''), /\bP-[A-Z]+/)
    }
    for (const f of draft.factIds) assert.ok(a.facts.has(f), `unknown ${f}`)
    assert.equal(turnaroundPlan(ctx('SME0001').analysis), null)
  })

  it('never advises more than the client needs: the limit already held is taken off the main loan', () => {
    const a = ctx('SME1091').analysis
    assert.deepEqual(a.headline?.components.map((c) => [c.productId, c.q]), [['P-VPB-LIMIT', 134_259_000], ['P-VPB-FACT', 3_900_489_000]])
    assert.equal(a.headline?.totalQ, a.forecast.N)
    assert.equal(a.facts.get('F-SME1091-HEAD-COST')?.value, 115_110_111)
    assert.equal(a.facts.get('F-SME1091-HEAD-COSTNET')?.value, 112_227_220)
    assert.equal(a.decision, 'BORROW')
    assert.equal(a.ranking[0]?.productId, 'P-VPB-FACT')
    const draft = replyToRm(RM_QUICK_ASKS.rewrite, ctx('SME1091')).draft ?? ''
    assert.ok(draft.includes('Dùng 134,26 triệu [F-SME1091-P-VPB-LIMIT-Q] còn trống'))
    assert.ok(draft.includes('Vay 3,9 tỷ [F-SME1091-HEAD-QNET]'))
    for (const s of raw.smes) {
      const x = analyzeCase(s, { products })
      if (x.headline) assert.ok(x.headline.totalQ <= x.forecast.N, `${s.id} advises more than N`)
    }
  })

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
