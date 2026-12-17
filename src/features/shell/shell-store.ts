import { create } from 'zustand'

/** Transient shell UI state shared by the topbar, sidebar and command palette. Not persisted. */
interface ShellUiState {
  paletteOpen: boolean
  mobileNavOpen: boolean
  resetOpen: boolean
  setPaletteOpen: (v: boolean) => void
  togglePalette: () => void
  setMobileNavOpen: (v: boolean) => void
  setResetOpen: (v: boolean) => void
}

export const useShellUi = create<ShellUiState>((set, get) => ({
  paletteOpen: false,
  mobileNavOpen: false,
  resetOpen: false,
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  togglePalette: () => set({ paletteOpen: !get().paletteOpen }),
  setMobileNavOpen: (mobileNavOpen) => set({ mobileNavOpen }),
  setResetOpen: (resetOpen) => set({ resetOpen }),
}))
