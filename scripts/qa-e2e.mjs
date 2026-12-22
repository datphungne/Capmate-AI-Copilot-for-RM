// End-to-end QA: routes, interactions, layout assertions, axe, screenshots.
// Usage: node scripts/qa-e2e.mjs [baseUrl]   (default http://localhost:4180, run `vite preview --port 4180` first)
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import { mkdirSync } from 'node:fs'

const base = process.argv[2] ?? 'http://localhost:4180'
const demoPassword = process.env.CAPMATE_DEMO_PASSWORD
if (!demoPassword) throw new Error('Set CAPMATE_DEMO_PASSWORD to run authenticated E2E checks')
const OUT = '.qa/screenshots'
mkdirSync(OUT, { recursive: true })

const VIEWPORTS = [
  { name: '1440', width: 1440, height: 900 },
  { name: '1280', width: 1280, height: 720 },
  { name: '390', width: 390, height: 844 },
]
const PUBLIC = ['/', '/login', '/register', '/forgot-password']
const TABS = ['diagnosis', 'forecast', 'what-if', 'evaluate', 'recommend', 'approval']
const APP = [
  '/app', '/app/queue', '/app/pipeline', '/app/cases/SME0001',
  ...TABS.map((t) => `/app/cases/SME0001?tab=${t}`),
  '/app/cases/SME0007?tab=evaluate', '/app/products', '/app/audit', '/app/portal', '/app/portal/consent', '/app/portal/upload',
  ...['profile', 'workspace', 'appearance', 'security'].map((t) => `/app/settings?tab=${t}`),
  '/app/nope',
]
const AXE_ROUTES = new Set(['/', '/login', '/register', '/forgot-password', '/app', '/app/queue', '/app/pipeline', '/app/cases/SME0001?tab=approval', '/app/cases/SME0001?tab=what-if', '/app/products', '/app/audit', '/app/portal', '/app/settings?tab=appearance'])
const slug = (r) => (r === '/' ? 'home' : r.replace(/^\//, '').replace(/[^a-z0-9]+/gi, '-').replace(/-$/, ''))

const problems = []
const axeOut = []
const results = new Map() // route -> {status, notes[]}
const note = (route, ok, msg) => {
  const r = results.get(route) ?? { fail: 0, checks: 0 }
  r.checks++
  if (!ok) { r.fail++; problems.push(`${route}: ${msg}`) }
  results.set(route, r)
}
const check = (cond, label) => { if (!cond) problems.push(label) ; return cond }

const browser = await chromium.launch()

async function newPage(vp, theme) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, colorScheme: theme })
  await ctx.addInitScript((t) => { if (!sessionStorage.getItem('qa-init')) { localStorage.setItem('capmate-theme', t); sessionStorage.setItem('qa-init', '1') } }, theme)
  const page = await ctx.newPage()
  page.ctx = { current: '', tag: `${vp.name}/${theme}` }
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`[${page.ctx.tag}] ${page.ctx.current} console.error: ${m.text()}`) })
  page.on('pageerror', (e) => problems.push(`[${page.ctx.tag}] ${page.ctx.current} pageerror: ${e.message}`))
  page.on('requestfailed', (r) => { if (r.url().startsWith(base) && !/ERR_ABORTED/.test(r.failure()?.errorText ?? '')) problems.push(`[${page.ctx.tag}] ${page.ctx.current} requestfailed ${r.url()}`) })
  page.on('response', (r) => {
    if (r.status() >= 400 && r.url().startsWith(base) && !(page.ctx.current === '/nope' && r.request().resourceType() === 'document'))
      problems.push(`[${page.ctx.tag}] ${page.ctx.current} HTTP ${r.status()} ${r.url()}`)
  })
  return { ctx, page }
}

async function login(page, role) {
  page.ctx.current = '/login(role)'
  await page.goto(base + '/login', { waitUntil: 'networkidle' })
  if (role !== 'rm') await page.locator(`#role-${role}`).click()
  await page.getByRole('button', { name: /Điền email/ }).click()
  await page.locator('input[type="password"]').fill(demoPassword)
  await page.getByRole('button', { name: /^Đăng nhập$/ }).click()
  await page.waitForURL(/\/app/, { timeout: 8000 })
  await page.waitForLoadState('networkidle')
}

async function visit(page, vp, theme, route, { full = false, axe = false, isPublic = false } = {}) {
  page.ctx.current = route
  const tag = `[${vp.name}/${theme}] ${route}`
  const resp = await page.goto(base + route, { waitUntil: 'networkidle' })
  await page.waitForTimeout(450)
  const expect404 = route === '/nope'
  if (!expect404 && resp && resp.status() >= 400) problems.push(`${tag} HTTP ${resp.status()}`)
  const m = await page.evaluate(() => {
    const h = document.querySelector('header')
    const imgs = [...document.images].filter((i) => i.offsetParent !== null && i.loading !== 'lazy')
    return {
      sw: document.documentElement.scrollWidth, iw: innerWidth,
      h1: document.querySelectorAll('h1').length,
      nav: !!document.querySelector('aside[aria-label="Thanh bên"], header button[aria-label^="Mở bảng lệnh"]'),
      brokenImgs: imgs.filter((i) => i.naturalWidth === 0).map((i) => i.src),
      headerH: h ? Math.round(h.getBoundingClientRect().height) : 0,
      dark: document.documentElement.classList.contains('dark'),
    }
  })
  note(route, m.sw <= m.iw, `${tag} horizontal overflow ${m.sw}>${m.iw}`)
  if (!expect404 && route !== '/app/nope') note(route, m.h1 === 1, `${tag} h1 count=${m.h1}`)
  note(route, m.brokenImgs.length === 0, `${tag} broken images ${m.brokenImgs.join(',')}`)
  note(route, m.dark === (theme === 'dark'), `${tag} theme class mismatch`)
  if (isPublic) note(route, !m.nav, `${tag} app shell rendered on public route`)
  if (m.headerH > 0 && route.startsWith('/app')) note(route, m.headerH <= 64, `${tag} header wraps (height ${m.headerH})`)
  if (route === '/' && vp.name !== '390') {
    const inView = await page.evaluate(() => {
      const h1 = document.querySelector('h1')?.getBoundingClientRect()
      const cta = document.querySelector('main a[href="/login"], main a[href^="/login"], main a[href="/register"]')?.getBoundingClientRect()
      return { h1: !!h1 && h1.bottom <= innerHeight, cta: !!cta && cta.bottom <= innerHeight }
    })
    note(route, inView.h1, `${tag} hero h1 below the fold`)
    note(route, inView.cta, `${tag} primary CTA below the fold`)
  }
  if (full) {
    // trigger scroll-reveal sections before the full-page capture
    await page.evaluate(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight; y += 400) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 90)) }
      window.scrollTo(0, 0)
    })
    await page.waitForTimeout(500)
  }
  const file = `${OUT}/${vp.name}-${theme}-${slug(route)}.png`
  if (full) await page.screenshot({ path: file, fullPage: true })
  else {
    await page.screenshot({ path: file })
    const scrollable = await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 200)
    if (scrollable) {
      await page.evaluate(() => window.scrollTo(0, innerHeight * 0.9))
      await page.waitForTimeout(150)
      await page.screenshot({ path: file.replace('.png', '-scrolled.png') })
      await page.evaluate(() => window.scrollTo(0, 0))
    }
  }
  if (axe && AXE_ROUTES.has(route)) {
    const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
    for (const v of res.violations)
      if (v.impact === 'serious' || v.impact === 'critical') {
        axeOut.push(`${tag} ${v.impact} ${v.id} x${v.nodes.length}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`)
        note(route, false, `axe ${v.id}`)
      }
  }
}

/* ---------------- route sweep ---------------- */
for (const vp of VIEWPORTS) {
  for (const theme of vp.name === '1440' ? ['light', 'dark'] : ['light']) {
    const { ctx, page } = await newPage(vp, theme)
    for (const r of PUBLIC) await visit(page, vp, theme, r, { full: r === '/', axe: true, isPublic: true })
    await visit(page, vp, theme, '/nope')
    await login(page, 'rm')
    for (const r of APP) await visit(page, vp, theme, r, { axe: true })
    await ctx.close()
  }
}

/* ---------------- sme_owner ---------------- */
{
  const vp = VIEWPORTS[0]
  const { ctx, page } = await newPage(vp, 'light')
  await login(page, 'sme_owner')
  await visit(page, vp, 'light', '/app/portal', { axe: true })
  page.ctx.current = '/app/queue (sme_owner)'
  await page.goto(base + '/app/queue', { waitUntil: 'networkidle' })
  const txt = await page.locator('main').innerText()
  note('/app/queue (sme_owner)', /403|không có quyền|Không có quyền/i.test(txt), '403 view missing for sme_owner')
  await page.screenshot({ path: `${OUT}/1440-light-app-queue-sme_owner-403.png` })
  await ctx.close()
}

/* ---------------- interactions ---------------- */
for (const vp of VIEWPORTS) {
  const { ctx, page } = await newPage(vp, 'light')
  const t = `[${vp.name}]`
  try {
    // landing preview
    page.ctx.current = '/ (interactions)'
    await page.goto(base + '/', { waitUntil: 'networkidle' })
    await page.getByRole('tab', { name: 'Dòng tiền' }).click()
    check(await page.getByRole('tab', { name: 'Dòng tiền' }).getAttribute('data-state') === 'active', `${t} preview tab did not activate`)
    const sw = page.getByRole('switch', { name: /lùi hạn/i })
    await sw.click()
    check((await sw.getAttribute('aria-checked')) === 'true', `${t} Lùi hạn toggle did not switch`)
    results.set('/ interactions', { fail: 0, checks: 1 })

    await login(page, 'rm')
    await page.goto(base + '/app', { waitUntil: 'networkidle' })
    // command palette
    if (vp.width >= 768) {
      page.ctx.current = '/app (palette)'
      await page.keyboard.press('Control+k')
      const input = page.getByPlaceholder(/Tìm trang, hồ sơ/)
      await input.waitFor({ timeout: 4000 })
      await input.fill('SME0001')
      await page.waitForTimeout(250)
      await page.keyboard.press('Enter')
      await page.waitForURL(/\/app\/cases\/SME0001/, { timeout: 5000 })
    }
    // notifications
    page.ctx.current = '/app (notifications)'
    await page.goto(base + '/app', { waitUntil: 'networkidle' })
    await page.getByRole('button', { name: /^Thông báo/ }).click()
    await page.getByRole('dialog').first().waitFor({ timeout: 4000 }).catch(() => problems.push(`${t} notifications popover did not open`))
    if (vp.name === '1280') await page.screenshot({ path: `${OUT}/1280-light-app-notifications.png` })
    await page.keyboard.press('Escape')

    // queue search + drawer
    page.ctx.current = '/app/queue (interactions)'
    await page.goto(base + '/app/queue', { waitUntil: 'networkidle' })
    const search = page.getByRole('searchbox', { name: /Tìm theo mã hồ sơ/ })
    await search.fill('SME0001')
    await page.waitForTimeout(700)
    const row = page.locator('tr[aria-label="Xem nhanh hồ sơ SME0001"], button[aria-label="Xem nhanh hồ sơ SME0001"]').locator('visible=true').first()
    await row.click()
    await page.getByRole('dialog').first().waitFor({ timeout: 4000 }).catch(() => problems.push(`${t} queue drawer did not open`))
    await page.waitForTimeout(450)
    await page.screenshot({ path: `${OUT}/${vp.name}-light-app-queue-drawer.png` })
    await page.keyboard.press('Escape')

    // pipeline wizard + persistence
    page.ctx.current = '/app/pipeline (interactions)'
    await page.goto(base + '/app/pipeline?new=1', { waitUntil: 'networkidle' })
    const token = 'BIZ_' + Math.floor(0x1000 + Math.random() * 0xefff).toString(16).toUpperCase()
    await page.locator('#in-token').fill(token)
    await page.locator('#in-industry').click()
    await page.getByRole('option').first().click()
    await page.getByRole('button', { name: 'Tiếp tục' }).click()
    await page.locator('#in-need').fill('1200000000')
    await page.locator('#in-due').fill('2026-12-20')
    await page.getByRole('button', { name: 'Tiếp tục' }).click()
    if (vp.name === '1280') await page.screenshot({ path: `${OUT}/1280-light-app-pipeline-wizard.png` })
    await page.getByRole('button', { name: 'Tạo hồ sơ' }).click()
    await page.waitForTimeout(1200)
    check(!page.url().includes('new=1'), `${t} wizard param new=1 still in URL after create`)
    await page.reload({ waitUntil: 'networkidle' })
    await page.goto(base + '/app/pipeline', { waitUntil: 'networkidle' }) // detail drawer from ?case= would make the board inert
    const persisted = await page.getByRole('button', { name: new RegExp(`Mở chi tiết hồ sơ ${token}`) }).count()
    check(persisted > 0, `${t} created case ${token} did not persist after reload`)
    // move via menu
    await page.getByRole('button', { name: new RegExp(`Thao tác hồ sơ ${token}`) }).click()
    const items = page.getByRole('menuitem').filter({ hasNotText: 'Xem chi tiết' })
    const nItems = await items.count()
    if (check(nItems > 0, `${t} move menu has no targets`)) {
      const label = (await items.first().innerText()).trim()
      await items.first().click()
      await page.waitForTimeout(600)
      await page.reload({ waitUntil: 'networkidle' })
      check((await page.getByRole('button', { name: new RegExp(`Mở chi tiết hồ sơ ${token}`) }).count()) > 0, `${t} card vanished after move to "${label}"`)
    }
    // detail drawer
    await page.getByRole('button', { name: new RegExp(`Mở chi tiết hồ sơ ${token}`) }).click()
    await page.getByRole('dialog').first().waitFor({ timeout: 4000 }).catch(() => problems.push(`${t} pipeline detail drawer did not open`))
    await page.waitForTimeout(450)
    await page.screenshot({ path: `${OUT}/${vp.name}-light-app-pipeline-drawer.png` })
    await page.keyboard.press('Escape')

    // settings persistence
    page.ctx.current = '/app/settings?tab=appearance (interactions)'
    await page.goto(base + '/app/settings?tab=appearance', { waitUntil: 'networkidle' })
    await page.locator('#theme-dark').click()
    await page.waitForTimeout(300)
    check(await page.evaluate(() => document.documentElement.classList.contains('dark')), `${t} dark theme not applied`)
    await page.reload({ waitUntil: 'networkidle' })
    check(await page.evaluate(() => document.documentElement.classList.contains('dark')), `${t} dark theme lost after reload`)
    const checkedDensity = await page.locator('[id^="dens-"][data-state="checked"]').getAttribute('id')
    await page.locator('[id^="dens-"][data-state="unchecked"]').first().click()
    const newDensity = await page.locator('[id^="dens-"][data-state="checked"]').getAttribute('id')
    await page.reload({ waitUntil: 'networkidle' })
    check((await page.locator('[id^="dens-"][data-state="checked"]').getAttribute('id')) === newDensity && newDensity !== checkedDensity, `${t} density not persisted`)
    results.set('/app interactions', { fail: 0, checks: 1 })
  } catch (e) {
    problems.push(`${t} interaction script error on ${page.ctx.current}: ${String(e.message).split('\n')[0]}`)
  }
  await ctx.close()
}

await browser.close()
console.log('\nPER-ROUTE CHECKS')
for (const [r, v] of results) console.log(`  ${v.fail ? 'FAIL' : 'ok  '} ${r} (${v.checks} checks)`)
console.log('PROBLEMS:', problems.length); problems.forEach((p) => console.log('  ' + p))
console.log('AXE serious/critical:', axeOut.length); axeOut.forEach((p) => console.log('  ' + p))
process.exit(problems.length || axeOut.length ? 1 : 0)
