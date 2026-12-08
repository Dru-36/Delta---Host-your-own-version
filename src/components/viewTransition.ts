import { flushSync } from 'react-dom'

/**
 * Crossfades a same-page change (styles in index.css). The page takes no taps while a
 * transition runs, so use it for occasional switches, not controls tapped in quick succession.
 * Skipped where unsupported or when reduced motion is on.
 */
export function withViewTransition(update: () => void) {
  if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return update()
  document.startViewTransition(() => flushSync(update))
}
