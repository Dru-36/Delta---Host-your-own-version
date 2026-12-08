/** Sets (a week's or a workout's, secondary muscles counting half) at which a muscle takes the next shade. */
export const SHADE_MID = 5
export const SHADE_HIGH = 10

export const SHADE_TOP = 15

export type Shade = 0 | 1 | 2 | 3 | 4

export function shadeStep(sets: number): Shade {
  if (sets >= SHADE_TOP) return 4
  if (sets >= SHADE_HIGH) return 3
  if (sets >= SHADE_MID) return 2
  return sets > 0 ? 1 : 0
}

/** Untrained sits back in the surface tone; trained steps go light, mid and full cobalt; the top step is the record lime. */
export const SHADE_FILL: Record<Shade, string> = {
  0: 'var(--surface-2)',
  1: 'color-mix(in srgb, var(--accent) 25%, transparent)',
  2: 'color-mix(in srgb, var(--accent) 60%, transparent)',
  3: 'var(--accent)',
  4: 'var(--pr-fill)',
}

export const SHADE_LEGEND: { shade: Shade; label: string }[] = [
  { shade: 0, label: '0' },
  { shade: 1, label: `1–${SHADE_MID - 1}` },
  { shade: 2, label: `${SHADE_MID}–${SHADE_HIGH - 1}` },
  { shade: 3, label: `${SHADE_HIGH}–${SHADE_TOP - 1}` },
  { shade: 4, label: `${SHADE_TOP}+` },
]

/** 12, 1.5: whole numbers stay whole. */
export const fmtSets = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

export const setsLabel = (n: number) => (n === 0 ? 'no sets' : `${fmtSets(n)} ${n === 1 ? 'set' : 'sets'}`)
