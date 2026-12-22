/**
 * Static demo mode (GitHub Pages build, VITE_STATIC_DEMO=1): no backend.
 * Reference data comes from files under BASE_URL/data, store state stays in localStorage (zustand persist),
 * and demo logins are verified in the browser against the same PBKDF2 hashes the backend stores.
 */
import { hydrateCatalogue } from '@/data/catalogue'
import { hydrateDemoAccounts, type DemoAccount } from '@/data/roles'
import { hydrateDemoCaseMetadata, type DemoCaseMetadata } from '@/data/cases'
import { hydrateInternalAssignees } from '@/features/pipeline/pipeline-model'
import type { RawPortfolio } from '@/data/types'
import type { AuthUser } from '@/store/authStore'

export const STATIC_DEMO = import.meta.env.VITE_STATIC_DEMO === '1'

interface Credential {
  email: string
  password_hash: string
}

export const dataUrl = (path: string): string => `${import.meta.env.BASE_URL}data/${path}`

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(dataUrl(path))
  if (!response.ok) throw new Error(`Cannot load ${path}: HTTP ${response.status}`)
  return (await response.json()) as T
}

let accounts: DemoAccount[] = []
let credentials: Credential[] = []

export async function initStaticDemo(): Promise<void> {
  const [portfolio, demoAccounts, caseMetadata, demoCredentials] = await Promise.all([
    getJson<RawPortfolio>('portfolio.json'),
    getJson<DemoAccount[]>('static/demo_accounts.json'),
    getJson<DemoCaseMetadata[]>('static/demo_case_metadata.json'),
    getJson<Credential[]>('static/demo_credentials.json'),
  ])
  accounts = demoAccounts
  credentials = demoCredentials
  hydrateCatalogue(portfolio.prods)
  hydrateDemoAccounts(demoAccounts)
  hydrateDemoCaseMetadata(caseMetadata)
  hydrateInternalAssignees()
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i++) bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return bytes
}

/** Same format as backend/app/core/security.py: pbkdf2_sha256$<iterations>$<salt hex>$<digest hex>. */
export async function verifyPbkdf2(password: string, stored: string): Promise<boolean> {
  const [algorithm, count, salt, expected] = stored.split('$')
  if (algorithm !== 'pbkdf2_sha256' || !count || !salt || !expected) return false
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: hexToBytes(salt), iterations: Number(count) },
    key,
    expected.length * 4,
  )
  const actual = new Uint8Array(bits)
  const wanted = hexToBytes(expected)
  let diff = actual.length ^ wanted.length
  for (let i = 0; i < Math.min(actual.length, wanted.length); i++) diff |= (actual[i] ?? 0) ^ (wanted[i] ?? 0)
  return diff === 0
}

export async function staticLogin(email: string, password: string): Promise<AuthUser | null> {
  const normalized = email.trim().toLowerCase()
  const credential = credentials.find((c) => c.email.toLowerCase() === normalized)
  if (!credential || !(await verifyPbkdf2(password, credential.password_hash))) return null
  const account = accounts.find((a) => a.email.toLowerCase() === normalized)
  return account ? { ...account, demo: true } : null
}

export const STATIC_UNSUPPORTED = 'Bản demo tĩnh (GitHub Pages) chỉ hỗ trợ đăng nhập tài khoản demo. Hãy chạy bản đầy đủ với backend để dùng chức năng này.'
