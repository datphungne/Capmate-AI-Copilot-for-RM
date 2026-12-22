import { useAuthStore, type AuthResult, type AuthUser, type RegisterPayload } from '@/store/authStore'
import { STATIC_DEMO, STATIC_UNSUPPORTED, staticLogin } from '@/lib/static-demo'

const api = import.meta.env.VITE_API_URL ?? '/api'

async function request(path: string, body: object): Promise<AuthResult> {
  try {
    const response = await fetch(`${api}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const payload = await response.json() as { user?: AuthUser; detail?: string }
    if (!response.ok || !payload.user) return { ok: false, error: payload.detail ?? `HTTP ${response.status}` }
    useAuthStore.setState({ user: payload.user, role: payload.user.role })
    return { ok: true, user: payload.user }
  } catch {
    return { ok: false, error: 'Không kết nối được máy chủ. Vui lòng thử lại.' }
  }
}

async function loginStatic(email: string, password: string): Promise<AuthResult> {
  const user = await staticLogin(email, password)
  if (!user) return { ok: false, error: 'Email hoặc mật khẩu không đúng' }
  useAuthStore.setState({ user, role: user.role })
  return { ok: true, user }
}

export function loginAccount(email: string, password: string): Promise<AuthResult> {
  return STATIC_DEMO ? loginStatic(email, password) : request('/auth/login', { email, password })
}

export async function registerAccount(payload: RegisterPayload): Promise<AuthResult> {
  if (STATIC_DEMO) return { ok: false, error: STATIC_UNSUPPORTED }
  return request('/auth/register', payload)
}

export async function changePassword(email: string, currentPassword: string, newPassword: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (STATIC_DEMO) return { ok: false, error: STATIC_UNSUPPORTED }
  try {
    const response = await fetch(`${api}/auth/change-password`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, currentPassword, newPassword }),
    })
    if (response.ok) return { ok: true }
    const payload = await response.json() as { detail?: string }
    return { ok: false, error: payload.detail ?? `HTTP ${response.status}` }
  } catch {
    return { ok: false, error: 'Không kết nối được máy chủ. Vui lòng thử lại.' }
  }
}

export async function requestPasswordReset(email: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (STATIC_DEMO) return { ok: false, error: STATIC_UNSUPPORTED }
  try {
    const response = await fetch(`${api}/auth/password-reset-request`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }),
    })
    if (response.ok) return { ok: true }
    const payload = await response.json() as { detail?: string }
    return { ok: false, error: payload.detail ?? `HTTP ${response.status}` }
  } catch {
    return { ok: false, error: 'Không kết nối được máy chủ. Vui lòng thử lại.' }
  }
}
