// Runtime smoke + a11y audit. Usage: node scripts/smoke.mjs [baseUrl]
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import { mkdirSync } from 'node:fs'

const base = process.argv[2] ?? 'http://localhost:4173'
const ids = ['SME0001', 'SME0007', 'SME1091', 'SME0009']
const tabs = ['diagnosis', 'forecast', 'what-if', 'evaluate', 'recommend', 'approval']
const routes = ['/', '/cases/SME0001']
for (const id of ids) for (const t of tabs) routes.push(`/cases/${id}?tab=${t}`)
routes.push('/audit', '/portal', '/portal/consent', '/portal/upload', '/portal/hkd', '/nope', '/?fail=1')
const shotRoutes = new Set(['/', '/cases/SME0001?tab=what-if', '/cases/SME0001?tab=approval', '/audit', '/portal', '/nope', '/?fail=1'])
const axeRoutes = new Set(['/', ...tabs.map((t) => `/cases/SME0001?tab=${t}`), '/cases/SME0009?tab=recommend', '/audit', '/portal', '/portal/consent', '/portal/upload', '/portal/hkd'])

mkdirSync('.qa', { recursive: true })
const browser = await chromium.launch()
const problems = []
const axeOut = []
for (const theme of ['light', 'dark']) {
  for (const width of [390, 1440]) {
    const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, colorScheme: theme })
    await ctx.addInitScript((t) => localStorage.setItem('capmate-theme', t), theme)
    const page = await ctx.newPage()
    let current = ''
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`[${theme}/${width}] ${current} console: ${m.text()}`) })
    page.on('pageerror', (e) => problems.push(`[${theme}/${width}] ${current} pageerror: ${e.message}`))
    for (const r of routes) {
      current = r
      const resp = await page.goto(base + r, { waitUntil: 'networkidle' })
      await page.waitForTimeout(400)
      if (!resp || resp.status() >= 400) problems.push(`[${theme}/${width}] ${r} HTTP ${resp?.status()}`)
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, h1: document.querySelectorAll('h1').length, dark: document.documentElement.classList.contains('dark') }))
      if (m.sw > m.iw) problems.push(`[${theme}/${width}] ${r} horizontal overflow ${m.sw}>${m.iw}`)
      if (m.h1 !== 1 && r !== '/nope') problems.push(`[${theme}/${width}] ${r} h1 count=${m.h1}`)
      if (m.dark !== (theme === 'dark')) problems.push(`[${theme}/${width}] ${r} theme class mismatch`)
      if (shotRoutes.has(r)) await page.screenshot({ path: `.qa/${theme}-${width}-${r.replace(/[^a-z0-9]+/gi, '_')}.png`, fullPage: true })
      if (width === 1440 && axeRoutes.has(r)) {
        const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
        for (const v of res.violations) if (v.impact === 'serious' || v.impact === 'critical') axeOut.push(`[${theme}] ${r} ${v.impact} ${v.id} x${v.nodes.length}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`)
      }
    }
    await ctx.close()
  }
}
await browser.close()
console.log('RUNTIME/LAYOUT PROBLEMS:', problems.length); problems.forEach((p) => console.log(' ', p))
console.log('AXE serious/critical:', axeOut.length); axeOut.forEach((p) => console.log(' ', p))
process.exit(problems.length || axeOut.length ? 1 : 0)
