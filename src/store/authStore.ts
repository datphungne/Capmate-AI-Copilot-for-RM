import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { fnv1a } from '../data/audit'
import { DEMO_ACCOUNTS, DEMO_PASSWORD, ROLES, type DemoAccount, type Role } from '../data/roles'
import { jsonStorage, storageKey } from '../lib/persist'

export interface AuthUser {
  id: string
  role: Role
  name: string
  email: string
  title: string
  branch: string
  businessCaseId: string | null
  businessToken: string | null
  /** true for the built-in demo personas */
  demo: boolean
}

export interface RegisterPayload {
  name: string
  email: string
  branch: string
  role: Role
  password: string
}

export type AuthResult = { ok: true; user: AuthUser } | { ok: false; error: string }

/** Registered local account. The password is kept only as a non-reversible hash (demo mock, no server). */
interface StoredAccount {
  user: AuthUser
  passwordHash: string
}

interface AuthState {
  user: AuthUser | null
  role: Role | null
  registered: readonly StoredAccount[]
  /** last simulated reset request, for the "email sent" state */
  lastReset: { email: string; at: string } | null
  login: (email: string, password: string) => AuthResult
  /** 1-click demo sign-in */
  loginAs: (role: Role) => AuthUser
  register: (payload: RegisterPayload) => AuthResult
  /** Simulated: always reports success for a well-formed email so accounts cannot be probed. */
  requestPasswordReset: (email: string) => { ok: true } | { ok: false; error: string }
  logout: () => void
}

export { DEMO_PASSWORD }

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const hash = (pw: string): string => fnv1a(`capmate-demo|${pw}`)
const norm = (email: string): string => email.trim().toLowerCase()

export function toAuthUser(a: DemoAccount): AuthUser {
  return {
    id: a.id,
    role: a.role,
    name: a.name,
    email: a.email,
    title: a.title,
    branch: a.branch,
    businessCaseId: a.businessCaseId,
    businessToken: a.businessToken,
    demo: true,
  }
}

/** Password rules used by the register form: at least 8 characters with a letter and a digit. */
export function passwordIssue(pw: string): string | null {
  if (pw.length < 8) return 'Mật khẩu cần ít nhất 8 ký tự'
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Mật khẩu cần có cả chữ và số'
  return null
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      role: null,
      registered: [],
      lastReset: null,
      login: (email, password) => {
        const e = norm(email)
        if (!EMAIL_RE.test(e)) return { ok: false, error: 'Email chưa đúng định dạng' }
        const demo = ROLES.map((r) => DEMO_ACCOUNTS[r]).find((a) => a.email === e)
        let user: AuthUser | null = null
        if (demo && password === DEMO_PASSWORD) user = toAuthUser(demo)
        else {
          const acc = get().registered.find((r) => r.user.email === e)
          if (acc && acc.passwordHash === hash(password)) user = acc.user
        }
        if (!user) return { ok: false, error: 'Email hoặc mật khẩu không đúng' }
        set({ user, role: user.role })
        return { ok: true, user }
      },
      loginAs: (role) => {
        const user = toAuthUser(DEMO_ACCOUNTS[role])
        set({ user, role })
        return user
      },
      register: (p) => {
        const email = norm(p.email)
        const name = p.name.trim()
        if (name.length < 2) return { ok: false, error: 'Vui lòng nhập họ tên' }
        if (!EMAIL_RE.test(email)) return { ok: false, error: 'Email chưa đúng định dạng' }
        const issue = passwordIssue(p.password)
        if (issue) return { ok: false, error: issue }
        const taken = ROLES.some((r) => DEMO_ACCOUNTS[r].email === email) || get().registered.some((r) => r.user.email === email)
        if (taken) return { ok: false, error: 'Email này đã có tài khoản' }
        const user: AuthUser = {
          id: `U_${fnv1a(email).slice(0, 4).toUpperCase()}`,
          role: p.role,
          name,
          email,
          title: p.branch.trim() || 'Thành viên mới',
          branch: p.branch.trim(),
          businessCaseId: null,
          businessToken: null,
          demo: false,
        }
        set({ registered: [...get().registered, { user, passwordHash: hash(p.password) }], user, role: user.role })
        return { ok: true, user }
      },
      requestPasswordReset: (email) => {
        const e = norm(email)
        if (!EMAIL_RE.test(e)) return { ok: false, error: 'Email chưa đúng định dạng' }
        set({ lastReset: { email: e, at: new Date().toISOString() } })
        return { ok: true }
      },
      logout: () => set({ user: null, role: null }),
    }),
    {
      name: storageKey('auth'),
      version: 1,
      storage: jsonStorage(),
      partialize: (s) => ({ user: s.user, role: s.role, registered: s.registered, lastReset: s.lastReset }),
    },
  ),
)

export function resetAuthStore(): void {
  useAuthStore.setState({ user: null, role: null, registered: [], lastReset: null })
}
