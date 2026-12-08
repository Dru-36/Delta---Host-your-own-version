// Derived from Pulse's src/core/algorithms/fitnessLevel.ts; see NOTICE.
// VO2 max percentile for age decade and sex from the FRIEND treadmill reference standards, and a
// category from the percentile. Changes from Pulse: it picks the newest VO2 max within a year (Fitbit
// can go months without one), flags it stale after 90 days, and returns a status instead of throwing
// when VO2 max, sex or date of birth is missing.
import { FITNESS } from './config'
import { ageOn, epochDay, shiftDate } from './days'
import type { HealthDayInput, HealthProfile, Sex } from './types'

/** [x, y] points with ascending x. */
export type Knots = readonly (readonly [number, number])[]

/** Linear between knots, flat beyond the ends. */
export function piecewiseLinear(knots: Knots, x: number): number {
  const first = knots[0]!
  if (x <= first[0]) return first[1]
  for (let i = 1; i < knots.length; i++) {
    const [x1, y1] = knots[i]!
    if (x <= x1) {
      const [x0, y0] = knots[i - 1]!
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)
    }
  }
  return knots[knots.length - 1]![1]
}

export const FRIEND_PERCENTILES: readonly number[] = [5, 10, 25, 50, 75, 90, 95]

/**
 * Treadmill VO2 max (mL/kg/min), rows 20–29 … 70–79. Kaminsky et al. 2015, Mayo Clin Proc
 * 90(11):1515–1523, Table 2 (FRIEND; 7,783 tests).
 */
export const FRIEND_TREADMILL: Record<Sex, readonly (readonly number[])[]> = {
  male: [
    [29.0, 32.1, 40.1, 48.0, 55.2, 61.8, 66.3],
    [27.2, 30.2, 35.9, 42.4, 49.2, 56.5, 59.8],
    [24.2, 26.8, 31.9, 37.8, 45.0, 52.1, 55.6],
    [20.9, 22.8, 27.1, 32.6, 39.7, 45.6, 50.7],
    [17.4, 19.8, 23.7, 28.2, 34.5, 40.3, 43.0],
    [16.3, 17.1, 20.4, 24.4, 30.4, 36.6, 39.7],
  ],
  female: [
    [21.7, 23.9, 30.5, 37.6, 44.7, 51.3, 56.0],
    [19.0, 20.9, 25.3, 30.2, 36.1, 41.4, 45.8],
    [17.0, 18.8, 22.1, 26.7, 32.4, 38.4, 41.7],
    [16.0, 17.3, 19.9, 23.4, 27.6, 32.0, 35.9],
    [13.4, 14.6, 17.2, 20.0, 23.8, 27.0, 29.4],
    [13.1, 13.6, 15.6, 18.3, 20.8, 23.1, 24.1],
  ],
}

export type FitnessCategory = 'poor' | 'fair' | 'good' | 'excellent' | 'superior'

/** Under 20 uses the 20–29 row; 80 and over uses 70–79. */
const decadeRow = (age: number, sex: Sex) =>
  FRIEND_TREADMILL[sex][Math.min(5, Math.max(0, Math.floor(age / 10) - 2))]!

/** Percentile, linear between the published columns, clamped to [5, 95]. */
export function vo2maxPercentile(vo2max: number, age: number, sex: Sex): number {
  return piecewiseLinear(
    decadeRow(age, sex).map((v, i) => [v, FRIEND_PERCENTILES[i]!] as const),
    vo2max,
  )
}

export function fitnessCategory(percentile: number): FitnessCategory {
  const f = FITNESS.categoryFloors
  if (percentile >= f.superior) return 'superior'
  if (percentile >= f.excellent) return 'excellent'
  if (percentile >= f.good) return 'good'
  if (percentile >= f.fair) return 'fair'
  return 'poor'
}

/** The reference-percentile VO2 max for an age, linear between decade midpoints (25, 35 … 75). */
export function referenceVo2max(age: number, sex: Sex): number {
  const col = FRIEND_PERCENTILES.indexOf(FITNESS.referencePercentile)
  return piecewiseLinear(
    FRIEND_TREADMILL[sex].map((row, i) => [25 + 10 * i, row[col]!] as const),
    age,
  )
}

/** The newest VO2 max on or before `date` within FITNESS.lookbackDays. */
export function latestVo2max(
  days: readonly HealthDayInput[],
  date: string,
): { value: number; date: string } | null {
  const from = shiftDate(date, -FITNESS.lookbackDays)
  let best: { value: number; date: string } | null = null
  for (const d of days) {
    if (d.date > date || d.date < from || d.vo2_max == null || !(d.vo2_max > 0)) continue
    if (!best || d.date > best.date) best = { value: d.vo2_max, date: d.date }
  }
  return best
}

export type FitnessLevelResult =
  | { status: 'needs-vo2max' }
  | { status: 'needs-profile'; missing: ('sex' | 'date_of_birth')[] }
  | {
      status: 'ok'
      vo2max: number
      measuredOn: string
      /** True when the reading is older than FITNESS.staleAfterDays. */
      stale: boolean
      age: number
      percentile: number
      category: FitnessCategory
    }

export function fitnessLevel(
  days: readonly HealthDayInput[],
  date: string,
  profile: HealthProfile,
): FitnessLevelResult {
  const v = latestVo2max(days, date)
  if (!v) return { status: 'needs-vo2max' }
  const age = ageOn(profile.date_of_birth, date)
  const missing: ('sex' | 'date_of_birth')[] = []
  if (profile.sex !== 'male' && profile.sex !== 'female') missing.push('sex')
  if (age == null) missing.push('date_of_birth')
  if (missing.length || age == null) return { status: 'needs-profile', missing }
  const sex = profile.sex as Sex
  const percentile = vo2maxPercentile(v.value, age, sex)
  return {
    status: 'ok',
    vo2max: v.value,
    measuredOn: v.date,
    stale: epochDay(date) - epochDay(v.date) > FITNESS.staleAfterDays,
    age,
    percentile,
    category: fitnessCategory(percentile),
  }
}
