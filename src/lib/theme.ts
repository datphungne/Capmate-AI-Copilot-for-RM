export type ThemePreference = 'light' | 'dark' | 'system'

const STORAGE_KEY = 'capmate-theme'
const listeners = new Set<() => void>()

export function getStoredTheme(): ThemePreference {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY)
    return v === 'light' || v === 'dark' || v === 'system' ? v : 'system'
  } catch {
    return 'system'
  }
}

export function systemPrefersDark(): boolean {
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function resolveTheme(pref: ThemePreference): 'light' | 'dark' {
  return pref === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : pref
}

export function applyTheme(pref: ThemePreference): void {
  document.documentElement.classList.toggle('dark', resolveTheme(pref) === 'dark')
}

export function setTheme(pref: ThemePreference): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, pref)
  } catch {
    /* storage unavailable: preference lasts for this session only */
  }
  applyTheme(pref)
  listeners.forEach((l) => l())
}

/** Call once at startup (before render) to apply the stored theme and follow system changes. */
export function initTheme(): void {
  applyTheme(getStoredTheme())
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (getStoredTheme() === 'system') applyTheme('system')
    listeners.forEach((l) => l())
  })
}

/** useSyncExternalStore-compatible subscription. */
export function subscribeTheme(cb: () => void): () => void {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

/** Inline snippet for index.html to set the class before first paint. */
export const THEME_BOOT_SCRIPT = `try{var p=localStorage.getItem('${STORAGE_KEY}')||'system';var d=p==='dark'||(p==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d)}catch(e){}`
