import type { FitbitWorkout } from '../../db/types'

type Zones = Pick<FitbitWorkout, 'zone_light_min' | 'zone_moderate_min' | 'zone_vigorous_min' | 'zone_peak_min'>

export const ZONES = [
  { key: 'zone_light_min', label: 'Light', color: 'color-mix(in srgb, var(--accent) 28%, var(--surface-2))' },
  { key: 'zone_moderate_min', label: 'Moderate', color: 'color-mix(in srgb, var(--accent) 55%, var(--surface-2))' },
  { key: 'zone_vigorous_min', label: 'Vigorous', color: 'var(--accent)' },
  { key: 'zone_peak_min', label: 'Peak', color: 'var(--pr-fill)' },
] as const

/** A segmented bar of minutes per heart-rate zone. The words and numbers are shown beside it, so colour never carries it alone. */
export function ZoneBar({ w, height = 12 }: { w: Zones; height?: number }) {
  const parts = ZONES.map((z) => ({ ...z, min: w[z.key] ?? 0 })).filter((z) => z.min > 0)
  return (
    <div aria-hidden className="flex gap-0.5 overflow-hidden rounded-md bg-surface-2" style={{ height }}>
      {parts.map((z) => (
        <span key={z.key} style={{ flex: z.min, background: z.color }} />
      ))}
    </div>
  )
}
