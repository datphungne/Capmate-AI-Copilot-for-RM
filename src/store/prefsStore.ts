import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { jsonStorage, storageKey } from '../lib/persist'

export type Density = 'comfortable' | 'compact'
export type Language = 'vi' | 'en'

export const LANGUAGE_LABELS: Readonly<Record<Language, string>> = {
  vi: 'Tiếng Việt',
  en: 'English (thuật ngữ kỹ thuật)',
}

export const DENSITY_LABELS: Readonly<Record<Density, string>> = {
  comfortable: 'Thoải mái',
  compact: 'Gọn',
}

export interface NotificationPrefs {
  dueSoon: boolean
  draftPending: boolean
  consentChange: boolean
  documentUploaded: boolean
  emailDigest: boolean
}

export type FilterValue = string | number | boolean | null | readonly string[]

/** Saved filter combination for the triage queue. `filters` keys are defined by the queue screen. */
export interface QueuePreset {
  id: string
  name: string
  query: string
  filters: Readonly<Record<string, FilterValue>>
  createdAt: string
}

interface PrefsState {
  sidebarCollapsed: boolean
  density: Density
  /** overrides the role's default landing route when set (must start with /app) */
  landingRoute: string | null
  language: Language
  notifications: NotificationPrefs
  queuePresets: readonly QueuePreset[]

  setSidebarCollapsed: (v: boolean) => void
  toggleSidebar: () => void
  setDensity: (d: Density) => void
  setLandingRoute: (route: string | null) => void
  setLanguage: (l: Language) => void
  setNotificationPref: (key: keyof NotificationPrefs, value: boolean) => void
  addPreset: (name: string, query: string, filters: QueuePreset['filters']) => QueuePreset
  updatePreset: (id: string, patch: Partial<Pick<QueuePreset, 'name' | 'query' | 'filters'>>) => void
  removePreset: (id: string) => void
}

const DEFAULT_NOTIFICATIONS: NotificationPrefs = {
  dueSoon: true,
  draftPending: true,
  consentChange: true,
  documentUploaded: true,
  emailDigest: false,
}

const DEFAULTS = {
  sidebarCollapsed: false,
  density: 'comfortable' as Density,
  landingRoute: null as string | null,
  language: 'vi' as Language,
  notifications: DEFAULT_NOTIFICATIONS,
  queuePresets: [] as readonly QueuePreset[],
}

export const usePrefsStore = create<PrefsState>()(
  persist(
    (set, get) => ({
      ...DEFAULTS,
      setSidebarCollapsed: (v) => set({ sidebarCollapsed: v }),
      toggleSidebar: () => set({ sidebarCollapsed: !get().sidebarCollapsed }),
      setDensity: (density) => set({ density }),
      setLandingRoute: (route) => set({ landingRoute: route && route.startsWith('/app') ? route : null }),
      setLanguage: (language) => set({ language }),
      setNotificationPref: (key, value) => set({ notifications: { ...get().notifications, [key]: value } }),
      addPreset: (name, query, filters) => {
        const preset: QueuePreset = {
          id: `preset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          name: name.trim() || 'Bộ lọc chưa đặt tên',
          query,
          filters,
          createdAt: new Date().toISOString(),
        }
        set({ queuePresets: [...get().queuePresets, preset] })
        return preset
      },
      updatePreset: (id, patch) =>
        set({ queuePresets: get().queuePresets.map((p) => (p.id === id ? { ...p, ...patch, name: patch.name?.trim() || p.name } : p)) }),
      removePreset: (id) => set({ queuePresets: get().queuePresets.filter((p) => p.id !== id) }),
    }),
    {
      name: storageKey('prefs'),
      version: 1,
      storage: jsonStorage(),
      partialize: (s) => ({
        sidebarCollapsed: s.sidebarCollapsed,
        density: s.density,
        landingRoute: s.landingRoute,
        language: s.language,
        notifications: s.notifications,
        queuePresets: s.queuePresets,
      }),
    },
  ),
)

export function resetPrefsStore(): void {
  usePrefsStore.setState({ ...DEFAULTS })
}
