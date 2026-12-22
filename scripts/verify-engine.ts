/* Golden-value check of the deterministic engine against BRD v2.0 section 4.2 / UC-02..05. */
import { readFileSync } from 'node:fs'
import { analyzeCase, urgentCounterfactual } from '../src/engine/analyze'
import { hydrateCatalogue, parseProduct } from '../src/data/catalogue'
import { hydrateDemoCaseMetadata } from '../src/data/cases'
import type { RawPortfolio } from '../src/data/types'

const raw = JSON.parse(readFileSync(new URL('../public/data/portfolio.json', import.meta.url), 'utf8')) as RawPortfolio
const products = raw.prods.map(parseProduct)
hydrateCatalogue(raw.prods)
hydrateDemoCaseMetadata(JSON.parse(readFileSync(new URL('../backend/app/demo_case_metadata.json', import.meta.url), 'utf8')))

type Golden = { B0: number; minB: number; minWeek: number; S: number; N: number; crit: string | null; slack: number | null; decision?: string; top?: string }
const golden: Record<string, Golden> = {
  SME0009: { B0: 679_344_000, minB: -4_959_512_000, minWeek: 4, S: 345_848_000, N: 5_305_360_000, crit: '2026-12-25', slack: 22 },
  SME1091: { B0: 1_722_765_000, minB: -3_157_704_000, minWeek: 4, S: 877_044_000, N: 4_034_748_000, crit: '2026-12-19', slack: 16 },
  SME0007: { B0: 231_134_000, minB: -3_076_525_000, minWeek: 26, S: 271_922_000, N: 3_348_447_000, crit: null, slack: null, decision: 'DO_NOT_BORROW' },
  SME0001: { B0: 1_539_342_000, minB: -3_044_578_000, minWeek: 4, S: 783_665_000, N: 3_828_243_000, crit: '2026-12-23', slack: 20 },
}

let fail = 0
const check = (label: string, got: unknown, want: unknown) => {
  const ok = got === want
  if (!ok) fail++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(26)} got=${String(got)} want=${String(want)}`)
}

for (const [id, g] of Object.entries(golden)) {
  const sme = raw.smes.find((s) => s.id === id)
  if (!sme) { fail++; console.log(`FAIL  ${id} missing`); continue }
  const a = analyzeCase(sme, { products })
  const f = a.forecast
  check(`${id} B(0)`, f.B[0], g.B0)
  check(`${id} min B(k)`, f.minB, g.minB)
  check(`${id} trough week`, f.minWeek, g.minWeek)
  check(`${id} S`, f.S, g.S)
  check(`${id} N`, f.N, g.N)
  check(`${id} critical date`, f.criticalDate, g.crit)
  check(`${id} slack`, f.slackDays, g.slack)
  if (g.decision) check(`${id} decision`, a.decision, g.decision)
  console.log(`      ${id} decision=${a.decision} regime=${a.regime.id} ranking=${a.ranking.map((r) => r.productId).join(',')} compute=${a.computeMs.toFixed(1)}ms`)
}
const s1 = raw.smes.find((s) => s.id === 'SME0001')
if (s1) {
  const u = urgentCounterfactual(s1, 10)
  console.log(`      SME0001 urgent10d regime=${u.regime.id} ranking=${u.ranking.map((r) => r.productId).join(',')}`)
}
console.log(fail === 0 ? '\nALL GOLDEN VALUES MATCH' : `\n${fail} MISMATCH(ES)`)
process.exit(fail === 0 ? 0 : 1)
