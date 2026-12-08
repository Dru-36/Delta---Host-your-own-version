import { useSyncExternalStore } from 'react'

/** Clinical is the light theme, Lab Night the dark one. `system` follows the phone. */
export type ThemePref = 'system' | 'light' | 'dark'

const KEY = 'delta:theme'
const BAR = { light: '#f4f6f4', dark: '#101412' }
const listeners = new Set<() => void>()
const media = () => (typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null)

export function themePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}

export function resolvedTheme(pref = themePref()): 'light' | 'dark' {
  return pref === 'system' ? (media()?.matches ? 'dark' : 'light') : pref
}

/** Sets `data-theme` on <html> and the browser bar colour. index.html runs the same before first paint. */
export function applyTheme() {
  const t = resolvedTheme()
  document.documentElement.dataset.theme = t
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[t])
  listeners.forEach((l) => l())
}

export function setThemePref(pref: ThemePref) {
  try {
    if (pref === 'system') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, pref)
  } catch {
    // Private mode: the choice lasts until the app closes.
  }
  applyTheme()
}

media()?.addEventListener('change', () => {
  if (themePref() === 'system') applyTheme()
})

/** The stored preference, re-rendering when it changes (for Settings). */
export function useThemePref(): ThemePref {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    themePref,
    () => 'system',
  )
}
