/**
 * Checks the engine against the organiser's own files (they are not in this repository).
 * Usage: npx tsx scripts/verify-dataset.ts <folder that holds practice_set/ and data/>
 *
 * Expected values are read from the organiser's CSV files only:
 *   practice_set/practice_t1_cashflow.csv     lowest balance, its week, first negative week
 *   data/weekly_cashflow_forecast.csv         closing balance of every week
 *   practice_set/practice_t1_eligibility.csv  eligibility flag per profile and product
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { hydrateCatalogue, parseProduct } from '../src/data/catalogue'
import type { RawPortfolio, Sme } from '../src/data/types'
import { buildView, DEFAULT_DELTAS, quickTriage } from '../src/engine/analyze'
import { evaluateRules, overallState } from '../src/engine/rules'

const FILES = {
  cash: 'practice_set/practice_t1_cashflow.csv',
  weekly: 'data/weekly_cashflow_forecast.csv',
  eligibility: 'practice_set/practice_t1_eligibility.csv',
} as const
/** rows each file is expected to hold; a shorter file must not pass as a full check */
const EXPECTED_ROWS = { cash: 50, weekly: 35_100, eligibility: 684 } as const

const root = process.argv[2]
if (!root) stop('Usage: npx tsx scripts/verify-dataset.ts <dataset folder>')
for (const f of Object.values(FILES)) if (!existsSync(join(root, f))) stop(`Missing file: ${join(root, f)}`)

function stop(message: string): never {
  console.error(message)
  process.exit(2)
}

/** The first `columns.length` fields of each row, looked up by header name. The files quote no commas in these columns. */
function read(file: string, columns: readonly string[]): string[][] {
  const [head = '', ...lines] = readFileSync(join(root ?? '', file), 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/)
  const names = head.split(',')
  const at = columns.map((c) => {
    const i = names.indexOf(c)
    return i >= 0 ? i : stop(`${file}: column ${c} not found (has ${names.join(', ')})`)
  })
  return lines.map((l) => {
    const cells = l.split(',')
    return at.map((i) => cells[i] ?? '')
  })
}

const raw = JSON.parse(readFileSync(new URL('../public/data/portfolio.json', import.meta.url), 'utf8')) as RawPortfolio
hydrateCatalogue(raw.prods)
const products = new Map(raw.prods.map(parseProduct).map((p) => [p.id, p]))
const smes = new Map<string, Sme>(raw.smes.map((s) => [s.id, s]))
const forecasts = new Map(raw.smes.map((s) => [s.id, quickTriage(s).forecast]))

let failed = false
function report(name: string, total: number, expected: number, wrong: readonly string[]): void {
  const complete = total === expected
  if (wrong.length > 0 || !complete) failed = true
  console.log(`${wrong.length === 0 && complete ? 'PASS' : 'FAIL'}  ${name}: ${total - wrong.length}/${total}${complete ? '' : ` (expected ${expected} rows)`}`)
  for (const w of wrong) console.log(`      ${w}`)
}

const cash = read(FILES.cash, ['case_id', 'so_du_thap_nhat_vnd', 'tuan_so_du_thap_nhat', 'tuan_am_dau_tien'])
report('Cash-flow practice cases', cash.length, EXPECTED_ROWS.cash, cash.flatMap(([id = '', low, week, firstNeg]) => {
  const f = forecasts.get(id)
  const got = f ? [f.minB, f.minWeek, f.firstNegWeek ?? ''].join(' | ') : 'profile not found'
  const want = [low, week, firstNeg].join(' | ')
  return got === want ? [] : [`${id}: engine ${got}, organiser ${want}`]
}))

const weekly = read(FILES.weekly, ['sme_id', 'tuan', 'so_du_cuoi_vnd'])
report('Weekly closing balances', weekly.length, EXPECTED_ROWS.weekly, weekly.flatMap(([id = '', week, balance]) => {
  const got = forecasts.get(id)?.B[Number(week)]
  return got === Number(balance) ? [] : [`${id} week ${week}: engine ${got}, organiser ${balance}`]
}))

const flags = read(FILES.eligibility, ['case_id', 'ma_san_pham', 'phu_hop'])
report('Eligibility flags', flags.length, EXPECTED_ROWS.eligibility, flags.flatMap(([id = '', code = '', flag]) => {
  const sme = smes.get(id)
  const product = products.get(code)
  if (!sme || !product) return [`${id} ${code}: not found`]
  const state = overallState(evaluateRules(buildView(sme, DEFAULT_DELTAS), product))
  return (state === 'FAIL' ? '0' : '1') === flag ? [] : [`${id} ${code}: engine ${state}, organiser ${flag}`]
}))

process.exit(failed ? 1 : 0)
