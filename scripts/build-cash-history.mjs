/**
 * Build public/data/cash-history.json from the organiser's dataset: 12 months of ACTUAL cash in and out per SME.
 * Only monthly totals are kept. Counterparty names, account numbers and transaction texts are never copied.
 * Fails when a profile's opening balance plus its transactions does not equal its statement balance.
 * Run: node scripts/build-cash-history.mjs <path to the extracted dataset "data" folder>
 */
import { createReadStream, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const source = process.argv[2]
if (!source) throw new Error('Usage: node scripts/build-cash-history.mjs <dataset data folder>')

const MONTHS = ['2025-12', ...Array.from({ length: 11 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`)]
/** Days after the last full month, up to the snapshot date. Kept apart so a few days never look like a bad month. */
const CURRENT_MONTH = '2026-12'
const GROUP = {
  chi_nha_cung_cap: 'supplier',
  chi_luong: 'payroll',
  chi_mat_bang: 'rent',
  chi_lai_vay: 'interest',
}
const GROUPS = ['supplier', 'payroll', 'rent', 'interest', 'other']

function splitCsv(line) {
  const cells = []
  let cell = ''
  let quoted = false
  for (const ch of line) {
    if (ch === '"') quoted = !quoted
    else if (ch === ',' && !quoted) {
      cells.push(cell)
      cell = ''
    } else cell += ch
  }
  return [...cells, cell]
}

async function* rows(name) {
  let header = null
  for await (const line of createInterface({ input: createReadStream(join(source, name), 'utf8'), crlfDelay: Infinity })) {
    if (!line) continue
    const cells = splitCsv(line.replace(/^\uFEFF/, ''))
    if (header) yield Object.fromEntries(header.map((key, i) => [key, cells[i] ?? '']))
    else header = cells
  }
}

const accounts = new Map()
for await (const a of rows('bank_accounts.csv')) {
  if (a.loai_tien !== 'VND') continue
  accounts.set(a.account_id, {
    sme: a.sme_id,
    open: Number(a.so_du_dau_ky_vnd),
    close: Number(a.so_du_so_sach_vnd),
    in: MONTHS.map(() => 0),
    out: MONTHS.map(() => 0),
    recent: [0, 0],
    groups: Object.fromEntries(GROUPS.map((g) => [g, 0])),
  })
}

for await (const t of rows('bank_transactions.csv')) {
  const account = accounts.get(t.account_id)
  if (!account || t.trang_thai !== 'thanh_cong') continue
  const amount = Number(t.so_tien_vnd)
  if (t.ngay.startsWith(CURRENT_MONTH)) {
    account.recent[t.huong === 'ghi_co' ? 0 : 1] += amount
    continue
  }
  const month = MONTHS.indexOf(t.ngay.slice(0, 7))
  if (month < 0) throw new Error(`Transaction ${t.txn_id} is outside the 12 months: ${t.ngay}`)
  if (t.huong === 'ghi_co') account.in[month] += amount
  else {
    account.out[month] += amount
    account.groups[GROUP[t.loai] ?? 'other'] += amount
  }
}

const sum = (values) => values.reduce((a, b) => a + b, 0)
const thousand = (v) => Math.round(v / 1000)
const smes = {}
for (const a of accounts.values()) {
  if (a.open + sum(a.in) - sum(a.out) + a.recent[0] - a.recent[1] !== a.close) throw new Error(`${a.sme}: transactions do not reconcile with the statement balance`)
  if (smes[a.sme]) throw new Error(`${a.sme}: more than one VND account`)
  smes[a.sme] = { open: thousand(a.open), close: thousand(a.close), in: a.in.map(thousand), out: a.out.map(thousand), recent: a.recent.map(thousand), groups: GROUPS.map((g) => thousand(a.groups[g])) }
}

const target = join(dirname(fileURLToPath(import.meta.url)), '../public/data/cash-history.json')
writeFileSync(target, JSON.stringify({ months: MONTHS, groups: GROUPS, smes }))
console.log(`cash history: ${Object.keys(smes).length} profiles reconciled -> public/data/cash-history.json`)
