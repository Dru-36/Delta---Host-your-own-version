// Arc maths and wording for the Dial. Pure, so it is unit tested.

/** Ring radius in a 100-unit viewBox, and the stroke that leaves room for round caps. */
export const DIAL = { r: 44, stroke: 9 } as const
export const CIRC = 2 * Math.PI * DIAL.r

export type Band = 'red' | 'yellow' | 'green'

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

/** Share of the ring a value fills, 0–1; 0 for a missing or non-finite value. */
export function fillFraction(value: number | null, max: number): number {
  return value == null || !Number.isFinite(value) || max <= 0 ? 0 : clamp01(value / max)
}

/** stroke-dashoffset that leaves `fraction` of the ring drawn (offset = circumference when empty). */
export function arcOffset(fraction: number): number {
  return CIRC * (1 - clamp01(fraction))
}

/** Dash pattern and offset for a band from `low` to `high` on a 0–`max` ring, drawn from 12 o'clock. */
export function bandArc(low: number, high: number, max: number): { dash: string; offset: number } {
  const a = clamp01(low / max)
  const b = clamp01(high / max)
  const len = Math.max(0, b - a) * CIRC
  return { dash: `${len} ${CIRC - len}`, offset: -a * CIRC }
}

export const bandColor = (band: Band): string => `var(--recovery-${band})`

export const bandName: Record<Band, string> = { red: 'red', yellow: 'yellow', green: 'green' }

/** Spoken label, e.g. "Recovery 39 percent, yellow" or "Strain 11.2 of 21, target 10 to 13". */
export function dialLabel(
  name: string,
  o: { value: string | null; percent?: boolean; max?: number; band?: Band; target?: { low: number; high: number } | null; calibrating?: { nights: number; needed: number } },
): string {
  if (o.calibrating) return `${name} calibrating, ${o.calibrating.nights} of ${o.calibrating.needed} nights`
  if (o.value == null) return `${name}, no data`
  const core = o.percent ? `${name} ${o.value} percent` : o.max ? `${name} ${o.value} of ${o.max}` : `${name} ${o.value}`
  const parts = [core]
  if (o.band) parts.push(bandName[o.band])
  if (o.target) parts.push(`target ${Math.round(o.target.low)} to ${Math.round(o.target.high)}`)
  return parts.join(', ')
}
