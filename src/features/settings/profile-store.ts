import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { jsonStorage, storageKey } from '@/lib/persist'
import { resetDemoData } from '@/lib/demo'
import { useAuthStore, type AuthUser } from '@/store/authStore'

export interface ProfileOverride {
  name?: string
  branch?: string
  phone?: string
}

export interface DeviceSession {
  id: string
  device: string
  place: string
  lastActive: string
  current: boolean
}

const SEED_SESSIONS: readonly DeviceSession[] = [
  { id: 'sess-current', device: 'Trình duyệt này', place: 'Hà Nội, Việt Nam', lastActive: 'Đang hoạt động', current: true },
  { id: 'sess-laptop', device: 'Laptop công ty · Windows', place: 'Hà Nội, Việt Nam', lastActive: '02/12/2026 17:48', current: false },
  { id: 'sess-phone', device: 'Điện thoại · Android', place: 'Hà Nội, Việt Nam', lastActive: '01/12/2026 21:05', current: false },
]

interface ProfileState {
  /** per user id */
  overrides: Readonly<Record<string, ProfileOverride>>
  sessions: readonly DeviceSession[]
  passwordChangedAt: string | null
  saveProfile: (userId: string, patch: ProfileOverride) => void
  signOutOthers: () => void
  markPasswordChanged: () => void
}

export const useProfileStore = create<ProfileState>()(
  persist(
    (set, get) => ({
      overrides: {},
      sessions: SEED_SESSIONS,
      passwordChangedAt: null,
      saveProfile: (userId, patch) => set({ overrides: { ...get().overrides, [userId]: { ...get().overrides[userId], ...patch } } }),
      signOutOthers: () => set({ sessions: get().sessions.filter((s) => s.current) }),
      markPasswordChanged: () => set({ passwordChangedAt: new Date().toISOString() }),
    }),
    {
      name: storageKey('profile'),
      version: 1,
      storage: jsonStorage(),
      partialize: (s) => ({ overrides: s.overrides, sessions: s.sessions, passwordChangedAt: s.passwordChangedAt }),
    },
  ),
)

export function resetProfileStore(): void {
  useProfileStore.setState({ overrides: {}, sessions: SEED_SESSIONS, passwordChangedAt: null })
}

/** Reset every demo store, including the profile overrides kept by the settings screen. */
export function resetAllDemoData(): void {
  resetDemoData()
  resetProfileStore()
}

export interface DisplayProfile extends AuthUser {
  phone: string
}

/** Signed-in user with the settings overrides (name, branch, phone) applied. */
export function useProfile(): DisplayProfile | null {
  const user = useAuthStore((s) => s.user)
  const override = useProfileStore((s) => (user ? s.overrides[user.id] : undefined))
  if (!user) return null
  return {
    ...user,
    name: override?.name?.trim() || user.name,
    branch: override?.branch?.trim() || user.branch,
    phone: override?.phone ?? '',
  }
}
