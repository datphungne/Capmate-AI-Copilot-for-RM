import { parseProduct } from './catalogue'
import type { Portfolio, RawPortfolio, Sme } from './types'
import { STATIC_DEMO, dataUrl } from '../lib/static-demo'

/** Minimum visible loading time so skeleton states can be seen (frontend standard: Loading state). */
export const MIN_LOAD_MS = 400

export class PortfolioLoadError extends Error {
  readonly simulated: boolean
  constructor(message: string, simulated: boolean) {
    super(message)
    this.name = 'PortfolioLoadError'
    this.simulated = simulated
  }
}

let cache: Promise<Portfolio> | null = null
let failNext = false
let failAlways = false

function readQueryFlag(): void {
  if (typeof window === 'undefined') return
  const v = new URLSearchParams(window.location.search).get('fail')
  if (v === '1') failNext = true
  if (v === 'always') failAlways = true
}
readQueryFlag()

/**
 * Make the next `loadPortfolio()` call reject (one-shot), so Error + Retry states can be demonstrated.
 * `?fail=1` in the URL does the same on first load; `?fail=always` keeps failing.
 */
export function setFailNext(value = true): void {
  failNext = value
  if (value) cache = null
}

export function resetPortfolioCache(): void {
  cache = null
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function fetchPortfolio(file = 'portfolio.json'): Promise<Portfolio> {
  const url = STATIC_DEMO
    ? dataUrl(file)
    : `${import.meta.env.VITE_API_URL ?? '/api'}${file === 'demo-cases.json' ? '/demo-snapshot' : '/portfolio'}`
  const res = await fetch(url)
  if (!res.ok) throw new PortfolioLoadError(`Không tải được dữ liệu danh mục (HTTP ${res.status})`, false)
  const raw = (await res.json()) as RawPortfolio
  if (!Array.isArray(raw.smes) || !Array.isArray(raw.prods))
    throw new PortfolioLoadError('Dữ liệu danh mục không đúng định dạng', false)
  return { asof: raw.asof, smes: raw.smes, prods: raw.prods.map(parseProduct) }
}

/** Load the 1,350-profile snapshot. Cached after success; always takes at least MIN_LOAD_MS. */
export function loadPortfolio(): Promise<Portfolio> {
  if (failNext || failAlways) {
    failNext = false
    cache = null
    return delay(MIN_LOAD_MS).then(() => {
      throw new PortfolioLoadError('Mô phỏng lỗi tải dữ liệu danh mục (fail=1)', true)
    })
  }
  if (cache) return cache
  const p = Promise.all([fetchPortfolio(), delay(MIN_LOAD_MS)]).then(([portfolio]) => portfolio)
  cache = p
  p.catch(() => {
    if (cache === p) cache = null
  })
  return p
}

export function findSme(portfolio: Portfolio, id: string): Sme | undefined {
  return portfolio.smes.find((s) => s.id === id)
}

let demoCache: Promise<Portfolio> | null = null

/**
 * Load only the four demo SMEs and the product catalogue (about 25 KB, built by
 * scripts/build-demo-snapshot.mjs). Used by the landing preview so it can run the real
 * engine without downloading the full snapshot. Cached after success.
 */
export function loadDemoSnapshot(): Promise<Portfolio> {
  if (demoCache) return demoCache
  const p = fetchPortfolio('demo-cases.json')
  demoCache = p
  p.catch(() => {
    if (demoCache === p) demoCache = null
  })
  return p
}
