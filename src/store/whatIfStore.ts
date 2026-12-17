import { create } from 'zustand'
import { DEFAULT_DELTAS } from '../engine/analyze'
import type { WhatIfDeltas } from '../engine/types'

/** Per-case What-If deltas. Values are simulated and never overwrite the locked baseline (FR-15). */
interface WhatIfState {
  byCase: Readonly<Record<string, WhatIfDeltas>>
  get: (caseId: string) => WhatIfDeltas
  patch: (caseId: string, delta: Partial<WhatIfDeltas>) => void
  reset: (caseId: string) => void
  isSimulated: (caseId: string) => boolean
}

export const useWhatIfStore = create<WhatIfState>()((set, get) => ({
  byCase: {},
  get: (caseId) => get().byCase[caseId] ?? DEFAULT_DELTAS,
  patch: (caseId, delta) => set({ byCase: { ...get().byCase, [caseId]: { ...get().get(caseId), ...delta } } }),
  reset: (caseId) => {
    const next = { ...get().byCase }
    delete next[caseId]
    set({ byCase: next })
  },
  isSimulated: (caseId) => JSON.stringify(get().get(caseId)) !== JSON.stringify(DEFAULT_DELTAS),
}))
