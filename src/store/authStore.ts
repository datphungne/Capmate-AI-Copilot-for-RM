import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Role } from '../data/roles'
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

interface AuthState {
  /** Display session after the backend has verified credentials. */
  user: AuthUser | null
  role: Role | null
  logout: () => void
}

/** Matches the register form and backend password rules. */
export function passwordIssue(pw: string): string | null {
  if (pw.length < 8) return 'Mật khẩu cần ít nhất 8 ký tự'
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Mật khẩu cần có cả chữ và số'
  return null
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      role: null,
      logout: () => set({ user: null, role: null }),
    }),
    {
      name: storageKey('auth'),
      version: 2,
      storage: jsonStorage(),
      partialize: (s) => ({ user: s.user, role: s.role }),
    },
  ),
)

export function resetAuthStore(): void {
  useAuthStore.setState({ user: null, role: null })
}
