// Weigh-ins from two places: typed in Delta (day_log) and from a Fitbit-linked scale (health_day).
// Pure.
import type { LocalDate } from '../dates'
import type { WeighIn } from './maintenance'

export interface MergedWeighIn extends WeighIn {
  /** 'scale' when the reading came from a Fitbit-linked scale; absent for one typed in Delta. */
  source?: 'scale'
}

/**
 * One weigh-in per date, oldest first: a typed one wins its date, and the scale fills the dates
 * without one. Scale readings that aren't a positive number are skipped.
 */
export function mergeScaleWeighIns(
  typed: readonly WeighIn[],
  scale: readonly { date: LocalDate; kg: number | null }[],
): MergedWeighIn[] {
  const byDate = new Map<LocalDate, MergedWeighIn>()
  for (const s of scale)
    if (s.kg != null && Number.isFinite(s.kg) && s.kg > 0) byDate.set(s.date, { date: s.date, kg: s.kg, source: 'scale' })
  for (const t of typed) byDate.set(t.date, { date: t.date, kg: t.kg })
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))
}
