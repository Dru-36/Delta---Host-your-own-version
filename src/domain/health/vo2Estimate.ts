// A VO2 max estimate for when Google has none (the Fitbit Air has no GPS, so Google only measures it
// after a phone-tracked outdoor run). Pure.
import { median } from './days'
import type { HealthDayInput } from './types'

export const VO2_ESTIMATE = {
  /** The ages and resting heart rates an estimate is given for. */
  minAge: 18,
  maxAge: 90,
  minRestingHr: 30,
  maxRestingHr: 110,
  /** Resting heart rate is the median of this many of the latest days that have one. */
  restingHrDays: 7,
} as const

/**
 * VO2 max ≈ 15.3 × HRmax ÷ HRrest (Uth et al. 2004), HRmax = 208 − 0.7 × age (Tanaka et al. 2001),
 * in mL/kg/min, rounded to one decimal; null without both inputs or outside 18–90 years / 30–110 bpm.
 * @param restingHr the median resting heart rate of the last 7 days that have one.
 */
export function estimateVo2max(restingHr: number | null, age: number | null): number | null {
  if (restingHr == null || age == null || !Number.isFinite(restingHr) || !Number.isFinite(age)) return null
  if (age < VO2_ESTIMATE.minAge || age > VO2_ESTIMATE.maxAge) return null
  if (restingHr < VO2_ESTIMATE.minRestingHr || restingHr > VO2_ESTIMATE.maxRestingHr) return null
  const maxHr = 208 - 0.7 * age
  return Math.round(((15.3 * maxHr) / restingHr) * 10) / 10
}

/** The median resting heart rate of the latest VO2_ESTIMATE.restingHrDays days up to `asOf` that have one. */
export function recentRestingHr(days: readonly HealthDayInput[], asOf: string): number | null {
  const latest = days
    .filter((d) => d.date <= asOf && d.resting_hr != null && d.resting_hr > 0)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, VO2_ESTIMATE.restingHrDays)
  return median(latest.map((d) => d.resting_hr!))
}
