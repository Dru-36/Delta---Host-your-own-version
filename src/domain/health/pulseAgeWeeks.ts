// Protocol's own (not derived; see NOTICE). Pulse Age week by week, the pace of aging taken from
// those weeks, whether Pulse Age is still calibrating, and the signals that move it. Everything is
// built on healthspan(): nothing here re-derives a hazard ratio, and nothing is stored.
import { HEALTHSPAN } from './config'
import { ageOn, epochDay, shiftDate, weekdayOfDate } from './days'
import { referenceVo2max } from './fitnessLevel'
import {
  healthspan,
  healthspanDays,
  healthspanFromDays,
  type HealthspanContribution,
  type HealthspanResult,
} from './healthspan'
import type { HealthContext, HealthDayInput, HealthProfile, Sex } from './types'

export const PULSE_AGE = {
  /** Days of health rows in Pulse Age's window before it stops calibrating (ours). */
  calibrationDays: 30,
  /** Weeks of Pulse Age the pace of aging is fitted over (ours). */
  paceWeeks: 6,
  /** Fewest weekly values, and shortest span between the first and last, for a pace (ours). */
  paceMinPoints: 3,
  paceMinSpanDays: 28,
  /** The pace is shown clamped to this range; the fitted value is returned as is. */
  paceDisplayMin: -1,
  paceDisplayMax: 3,
} as const

export type PulseAgeStatus = 'ok' | 'needs-profile' | 'needs-vo2max' | 'insufficient'

export interface PulseAgeAt {
  /** The date the estimate is taken on; rows after it are ignored. */
  asOf: string
  status: PulseAgeStatus
  result: HealthspanResult
  /** Pulse Age when ok, else null. */
  pulseAge: number | null
  /** True when Pulse Age stands on a VO₂ max estimated from resting heart rate and age, not a measured one. */
  vo2maxEstimated: boolean
  /**
   * Signed years per signal, largest effect first. When VO₂ max is the only thing missing, the
   * other signals are still scored (VO₂ max taken at the reference for your age and left out).
   */
  contributions: HealthspanContribution[]
  /** Days with a health row inside Pulse Age's window (the 6 months up to asOf). */
  dataDays: number
  /** True below PULSE_AGE.calibrationDays of rows, or while healthspan itself is provisional. */
  calibrating: boolean
}

export interface PulseAgeWeek extends PulseAgeAt {
  /** Monday … Sunday, YYYY-MM-DD. */
  monday: string
  sunday: string
  /** True for the week still running: it is taken on `today`, not its Sunday. */
  partial: boolean
}

/** The Monday on or before `date`. */
export function mondayOfDate(date: string): string {
  const wd = weekdayOfDate(date)
  return shiftDate(date, wd === 0 ? -6 : 1 - wd)
}

const statusOf = (r: HealthspanResult): PulseAgeStatus =>
  r.status === 'insufficient-data' ? 'insufficient' : r.status

/** Largest effect first; ties keep healthspan's order. */
export const byEffect = (cs: readonly HealthspanContribution[]): HealthspanContribution[] =>
  [...cs].sort((a, b) => Math.abs(b.years) - Math.abs(a.years))

/** Days with a health row in the `ageWindowDays` up to and including `asOf`. */
export function rowsInWindow(days: readonly HealthDayInput[], asOf: string): number {
  const from = shiftDate(asOf, -(HEALTHSPAN.ageWindowDays - 1))
  const dates = new Set<string>()
  for (const d of days) if (d.date >= from && d.date <= asOf) dates.add(d.date)
  return dates.size
}

/** The other signals' years while VO₂ max is missing: VO₂ max sits at the reference, so it adds 0. */
function withoutVo2max(
  days: readonly HealthDayInput[],
  asOf: string,
  profile: HealthProfile,
  context: HealthContext,
): HealthspanContribution[] {
  const age = ageOn(profile.date_of_birth, asOf)
  if (age == null || (profile.sex !== 'male' && profile.sex !== 'female')) return []
  const sex = profile.sex as Sex
  const r = healthspanFromDays(
    healthspanDays(days, asOf, profile, context),
    { age, sex, heightCm: profile.height_cm },
    asOf,
    referenceVo2max(age, sex),
  )
  return r.status === 'ok' ? r.contributions.filter((c) => c.key !== 'vo2max') : []
}

/** Pulse Age on one date, with what it needs to explain itself. */
export function pulseAgeAt(
  days: readonly HealthDayInput[],
  asOf: string,
  profile: HealthProfile,
  context: HealthContext = {},
): PulseAgeAt {
  const upTo = days.filter((d) => d.date <= asOf)
  const result = healthspan(upTo, asOf, profile, context)
  const dataDays = rowsInWindow(upTo, asOf)
  const contributions =
    result.status === 'ok'
      ? result.contributions
      : result.status === 'needs-vo2max'
        ? withoutVo2max(upTo, asOf, profile, context)
        : []
  return {
    asOf,
    status: statusOf(result),
    result,
    pulseAge: result.status === 'ok' ? result.pulseAge : null,
    vo2maxEstimated: result.status === 'ok' && result.vo2maxEstimated,
    contributions: byEffect(contributions),
    dataDays,
    calibrating:
      dataDays < PULSE_AGE.calibrationDays || (result.status === 'ok' && result.provisional),
  }
}

/**
 * Pulse Age for each Monday–Sunday week, oldest first: the `weeks` full weeks before the week of
 * `endDate`, then that week. Each is taken on its Sunday with only the rows up to that Sunday,
 * except a week still running on `today`, which is taken on `today` and marked partial. A week
 * starting after `today` is left out.
 */
export function weeklyPulseAge(
  days: readonly HealthDayInput[],
  endDate: string,
  today: string,
  profile: HealthProfile,
  context: HealthContext = {},
  weeks = 12,
): PulseAgeWeek[] {
  const lastMonday = mondayOfDate(endDate)
  const out: PulseAgeWeek[] = []
  for (let i = weeks; i >= 0; i--) {
    const monday = shiftDate(lastMonday, -7 * i)
    if (monday > today) continue
    const sunday = shiftDate(monday, 6)
    const partial = sunday > today
    out.push({ monday, sunday, partial, ...pulseAgeAt(days, partial ? today : sunday, profile, context) })
  }
  return out
}

export interface PaceOfAging {
  /** Years of Pulse Age per calendar year. 1 = ageing with the calendar; can be negative. Unclamped. */
  pace: number
  /** `pace` clamped to the ruler, −1 to 3. */
  display: number
  /** Weekly values the fit used. */
  points: number
  /** Days between the first and last of them. */
  spanDays: number
}

/**
 * Pace of aging, an estimate: the least-squares slope of Pulse Age against calendar time in years,
 * over the weeks with a Pulse Age among the last PULSE_AGE.paceWeeks of `weeks`.
 *
 *   x = each week's date (its Sunday, or today for the running week) in years
 *   y = that week's Pulse Age
 *   pace = Σ (x − x̄)(y − ȳ) / Σ (x − x̄)²       (Δ Pulse Age / Δ calendar)
 *
 * Pulse Age already includes your age, so with every signal unchanged it rises one year per year
 * and the pace is 1.0×; below 1 it rises slower than the calendar and below 0 it falls. Six weeks is
 * short and each week is noisy, so this is a direction, not a measurement. Null with fewer than
 * PULSE_AGE.paceMinPoints values or when they span less than PULSE_AGE.paceMinSpanDays.
 */
export function paceOfAging(weeks: readonly PulseAgeWeek[]): PaceOfAging | null {
  const pts = weeks
    .slice(-PULSE_AGE.paceWeeks)
    .flatMap((w) => (w.pulseAge == null ? [] : [{ day: epochDay(w.asOf), y: w.pulseAge }]))
  if (pts.length < PULSE_AGE.paceMinPoints) return null
  const spanDays = pts[pts.length - 1]!.day - pts[0]!.day
  if (spanDays < PULSE_AGE.paceMinSpanDays) return null
  const xs = pts.map((p) => p.day / 365.2425)
  const xm = xs.reduce((a, b) => a + b, 0) / xs.length
  const ym = pts.reduce((a, p) => a + p.y, 0) / pts.length
  let sxy = 0
  let sxx = 0
  pts.forEach((p, i) => {
    sxy += (xs[i]! - xm) * (p.y - ym)
    sxx += (xs[i]! - xm) ** 2
  })
  const pace = sxy / sxx
  return {
    pace,
    display: Math.min(PULSE_AGE.paceDisplayMax, Math.max(PULSE_AGE.paceDisplayMin, pace)),
    points: pts.length,
    spanDays,
  }
}
