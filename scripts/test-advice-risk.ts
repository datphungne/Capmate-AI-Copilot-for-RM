/**
 * Two things an RM must not miss: a non-credit client is never labelled "not urgent",
 * and a late payer raises the need next to the suggested loan without changing the loan.
 * Run with: npx tsx --tsconfig tsconfig.app.json --test scripts/test-advice-risk.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { statusMeta } from '../src/components/shared/status-badge'
import { hydrateCatalogue, parseProduct } from '../src/data/catalogue'
import { hydrateDemoCaseMetadata, registerCaseFacts } from '../src/data/cases'
import type { Product, RawPortfolio } from '../src/data/types'
import { analyzeCase, loanTerm, type CaseAnalysis } from '../src/engine'
import { containsBlockedPhrase } from '../src/engine/wording'
import { clientRisks } from '../src/features/case-decision/client-risks'
import { exceptionRequest, exceptionRequestText, RM_TODO } from '../src/features/case-decision/exception-request'
import { vpbankLever, vpbankLeverLines } from '../src/features/case-decision/vpbank-lever'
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

describe('What would make the VPBank option the better choice', () => {
  const products = raw.prods.map(parseProduct)
  const rerun = (sme: RawPortfolio['smes'][number], change: Partial<Product>) =>
    analyzeCase(sme, { products: products.map((p) => (p.id === 'P-VPB-REV' ? { ...p, ...change } : p)) }).ranking[0]

  it('gives targets that really put VPBank first when the engine runs again, for every losing market profile', () => {
    let rates = 0
    let fees = 0
    for (const sme of raw.smes) {
      const lever = vpbankLever(analyzeCase(sme, { products }))
      if (lever?.targetRate != null) {
        assert.ok(rerun(sme, { rateMin: lever.targetRate, rateMax: lever.targetRate })?.isVpbank, `${sme.id} rate ${lever.targetRate}`)
        rates++
      }
      if (lever?.targetFee != null) {
        assert.ok(rerun(sme, { feePct: lever.targetFee })?.isVpbank, `${sme.id} fee ${lever.targetFee}`)
        fees++
      }
    }
    assert.deepEqual([rates, fees], [449, 310])
  })

  it('names the price for SME0009, and the missing amount too for SME0001', () => {
    assert.deepEqual(vpbankLeverLines(analysis('SME0009')), [
      'Để lên hạng 1: giảm lãi từ 11,6% xuống 9,6%/năm, hoặc giảm phí từ 1,0% xuống 0,2%. Mức ưu đãi này cần VPBank duyệt.',
    ])
    assert.match(vpbankLeverLines(analysis('SME0001'))[1] ?? '', /^Hiện mới đủ 52% số cần\. Muốn vay nhiều hơn, khách cần thêm tài sản/)
  })

  it('asks for collateral only when the unsecured cap is the limit', () => {
    for (const sme of raw.smes) {
      const a = analyzeCase(sme, { products })
      const sizing = a.vpbankAlt?.plan?.sizing
      if (!sizing || sizing.cover >= 1) continue
      const secured = sme.col === 'hang_ton' || sizing.capacity > 2_000_000_000
      assert.equal(vpbankLeverLines(a).some((l) => l.includes('khách cần thêm tài sản')), !secured, sme.id)
    }
  })

  it('stays silent for VPBank-scope clients and when borrowing is not advised', () => {
    assert.deepEqual(vpbankLeverLines(analysis('SME1091')), [])
    assert.deepEqual(vpbankLeverLines(analysis('SME0007')), [])
  })
})

describe('Draft request for a price exception', () => {
  const minRate = raw.prods.map(parseProduct).find((p) => p.id === 'P-VPB-REV')?.rateMin
  const request = (id: string) => exceptionRequest(analysis(id), minRate)

  it('states the ask, what VPBank gives up and the catalogue floor for SME0009', () => {
    const r = request('SME0009')
    assert.ok(r)
    const text = exceptionRequestText('SME0009', r, '')
    const s = analysis('SME0009').vpbankAlt?.plan?.sizing
    assert.ok(s)
    assert.equal(s.useDays, 138)
    assert.match(text, /Giảm lãi từ 11,6% xuống 9,6%\/năm\. VPBank thu ít hơn khoảng 40\.117\.243/)
    assert.match(text, /Hoặc giảm phí từ 1,0% xuống 0,2%\. VPBank thu ít hơn khoảng 42\.442\.880/)
    assert.match(text, /lãi 9,6% thấp hơn mức thấp nhất trong danh mục của gói này \(11,0%\)/)
    assert.match(text, /Cần có quyết định trong 14 ngày/)
    assert.match(text, /Chi phí trên số vay: VPBank 5,39% \(285\.733\.608[^)]*\), MB 4,66% \(247\.238\.497/)
    assert.ok(text.includes(RM_TODO))
  })

  it('puts the undocumented repayment source first, before any price talk', () => {
    const r = request('SME0009')
    assert.ok(r?.blockers.some((b) => b.includes('chưa có chứng từ')))
    assert.ok(r)
    const text = exceptionRequestText('SME0009', r, '')
    assert.ok(text.indexOf('Cần làm rõ trước khi trình') < text.indexOf('Đề nghị\n'))
  })

  it('never lets the RM note claim an approval', () => {
    const r = request('SME0001')
    assert.ok(r)
    const text = exceptionRequestText('SME0001', r, 'Khoản vay đã được duyệt, khách trả lương qua VPBank')
    assert.equal(containsBlockedPhrase(text), false)
    assert.match(text, /khách trả lương qua VPBank/)
  })

  it('exists only when a better price can put VPBank first', () => {
    let count = 0
    for (const sme of raw.smes) {
      const a = analyzeCase(sme)
      const lever = vpbankLever(a)
      const r = exceptionRequest(a, minRate)
      assert.equal(r !== null, lever !== null && (lever.targetRate !== null || lever.targetFee !== null), sme.id)
      if (r) count++
    }
    assert.equal(count, 449)
    assert.equal(request('SME1091'), null)
    assert.equal(request('SME0007'), null)
  })
})

describe('Suggested loan term', () => {
  const term = (id: string, productId: string) => {
    const a = analysis(id)
    const sizing = a.products.find((p) => p.productId === productId)?.sizing
    assert.ok(sizing)
    return loanTerm(sizing, a.forecast)
  }

  it('covers the days until the repayment money arrives, in whole months', () => {
    assert.equal(term('SME0009', 'P-MB-WC').label, '5 tháng')
    assert.equal(term('SME0001', 'P-BIDV-PO').text, 'Nên vay khoảng 3 tháng: cần tiền 83 ngày, gói này cho vay tối đa 180 ngày.')
    assert.equal(term('SME1091', 'P-VPB-FACT').label, '3 tháng')
  })

  it('suggests nothing when the money is needed longer than the product allows, or has no date', () => {
    assert.equal(loanTerm({ useDays: 181, tenorDays: 180, datedRepayment: null }, { recoveryWeek: 26 }).label, null)
    assert.equal(loanTerm({ useDays: 90, tenorDays: 180, datedRepayment: null }, { recoveryWeek: null }).label, null)
    assert.equal(loanTerm({ useDays: 95, tenorDays: 100, datedRepayment: null }, { recoveryWeek: 15 }).label, '100 ngày')
  })
})
