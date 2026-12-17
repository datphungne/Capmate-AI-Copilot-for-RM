// Writes public/data/demo-cases.json: the four demo SMEs and the product catalogue only,
// so the landing page can run the real engine without downloading the full 1,350-profile snapshot.
import { readFileSync, writeFileSync } from 'node:fs'

const DEMO_IDS = ['SME0009', 'SME1091', 'SME0007', 'SME0001']
const src = new URL('../public/data/portfolio.json', import.meta.url)
const out = new URL('../public/data/demo-cases.json', import.meta.url)

const full = JSON.parse(readFileSync(src, 'utf8'))
const smes = DEMO_IDS.map((id) => {
  const s = full.smes.find((x) => x.id === id)
  if (!s) throw new Error(`Missing demo SME ${id} in portfolio.json`)
  return s
})
writeFileSync(out, JSON.stringify({ asof: full.asof, smes, prods: full.prods }))
console.log(`demo-cases.json: ${smes.length} SMEs, ${full.prods.length} products`)
