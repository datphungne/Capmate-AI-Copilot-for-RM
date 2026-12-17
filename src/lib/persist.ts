import { createJSONStorage, type PersistStorage } from 'zustand/middleware'

/** Every persisted key starts with this prefix; `resetDemoData()` clears them. */
export const STORAGE_PREFIX = 'capmate:'
/** Bump the suffix when a persisted shape changes incompatibly. */
export const storageKey = (name: string, version = 1): string => `${STORAGE_PREFIX}${name}:v${version}`

const memory = new Map<string, string>()
const memoryStorage: Storage = {
  get length() {
    return memory.size
  },
  clear: () => memory.clear(),
  getItem: (k) => memory.get(k) ?? null,
  key: (i) => Array.from(memory.keys())[i] ?? null,
  removeItem: (k) => void memory.delete(k),
  setItem: (k, v) => void memory.set(k, v),
}

function resolveStorage(): Storage {
  try {
    const s = globalThis.localStorage
    const probe = `${STORAGE_PREFIX}probe`
    s.setItem(probe, '1')
    s.removeItem(probe)
    return s
  } catch {
    return memoryStorage
  }
}

/** JSON storage over localStorage, falling back to memory (private mode, Node scripts). */
export function jsonStorage<S>(): PersistStorage<S> {
  return createJSONStorage<S>(resolveStorage) as PersistStorage<S>
}

/** Remove every `capmate:*` key except those whose key starts with one of `keep`. */
export function clearPersisted(keep: readonly string[] = []): void {
  const s = resolveStorage()
  const keys: string[] = []
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i)
    if (k && k.startsWith(STORAGE_PREFIX) && !keep.some((p) => k.startsWith(p))) keys.push(k)
  }
  for (const k of keys) s.removeItem(k)
}

/** Resolve after `ms` (default 350) to make async views show their loading state. */
export function simulateLatency(ms = 350): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
