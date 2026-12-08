// Maintenance calories, macros, trend weight and the weekly update (PRD "Adaptive maintenance formula").
// Pure functions: no React, no Dexie. Dates are local 'YYYY-MM-DD'.
import type { ActivityLevel, Goal, MacroOverride, Sex } from '../../db/types'
import { ACTIVITY_FACTORS, CHECK_IN, DEFAULT_MACROS, GOAL, MAINTENANCE } from '../config'
import { addDays, daysBetween, parseLocalDate, toLocalDate, type LocalDate } from '../dates'

const roundTo = (n: number, step: number) => Math.round(n / step) * step

/** Whole years old on `date`. */
export function ageOn(dateOfBirth: LocalDate, date: LocalDate): number {
  const [by, bm, bd] = dateOfBirth.split('-').map(Number)
  const [y, m, d] = date.split('-').map(Number)
  return y! - by! - (m! < bm! || (m === bm && d! < bd!) ? 1 : 0)
}

export interface BodyFacts {
  sex: Sex
  weightKg: number
  heightCm: number
  dateOfBirth: LocalDate
  activity: ActivityLevel
}

/** Mifflin-St Jeor resting energy: 10W + 6.25H − 5A + s (s = +5 men, −161 women). */
export function restingEnergy(f: Omit<BodyFacts, 'activity'>, today: LocalDate): number {
  const s = f.sex === 'male' ? 5 : -161
  return 10 * f.weightKg + 6.25 * f.heightCm - 5 * ageOn(f.dateOfBirth, today) + s
}

/** Starting estimate: resting energy × activity factor, rounded to 10 kcal. */
export function estimateMaintenance(f: BodyFacts, today: LocalDate): number {
  return roundTo(restingEnergy(f, today) * ACTIVITY_FACTORS[f.activity], MAINTENANCE.roundToKcal)
}

export interface MacroTargets {
  protein_g: number
  carb_g: number
  fat_g: number
}

/**
 * Protein 1.8 g/kg (2.0 on a cut) and fat 25 % of calories by default (or your own grams); carbs
 * fill what's left, so the three always add up to the calorie target. Whole grams.
 */
export function macrosFor(kcal: number, weightKg: number | null, override?: MacroOverride | null, goal: Goal = 'maintain'): MacroTargets {
  const perKg = goal === 'cut' ? GOAL.cutProteinGPerKg : DEFAULT_MACROS.proteinGPerKg
  const protein_g = override ? override.protein_g : weightKg ? Math.round(perKg * weightKg) : 0
  const fat_g = override ? override.fat_g : Math.round((DEFAULT_MACROS.fatFractionOfKcal * kcal) / 9)
  const carb_g = Math.max(0, Math.round((kcal - 4 * protein_g - 9 * fat_g) / 4))
  return { protein_g, carb_g, fat_g }
}

/** A goal's planned rate (% of body weight per week), falling back to the default for it. */
export function goalRate(goal: Goal, ratePct: number | null | undefined): number {
  return goal === 'maintain' ? 0 : ratePct ?? GOAL[goal].defaultPct
}

/**
 * Daily calories off maintenance for a goal: the weekly change in body mass at 7,700 kcal per kg,
 * spread over 7 days. Negative for a cut, positive for a gain, 0 to maintain.
 */
export function goalAdjustment(goal: Goal, ratePct: number | null | undefined, weightKg: number | null): number {
  if (goal === 'maintain' || !weightKg) return 0
  const perWeekKg = (goalRate(goal, ratePct) / 100) * weightKg
  return ((goal === 'cut' ? -1 : 1) * perWeekKg * MAINTENANCE.kcalPerKg) / 7
}

/**
 * The calorie target for a maintenance estimate and goal, rounded to 10 kcal. A cut never goes
 * below `floor` (resting energy, or the minimum when that isn't known).
 */
export function goalTarget(a: { maintenance: number; goal: Goal; ratePct: number | null | undefined; weightKg: number | null; floor: number }): number {
  if (a.goal === 'maintain') return a.maintenance
  const kcal = roundTo(a.maintenance + goalAdjustment(a.goal, a.ratePct, a.weightKg), MAINTENANCE.roundToKcal)
  return Math.max(roundTo(a.floor, MAINTENANCE.roundToKcal), kcal)
}

/** The maintenance estimate behind a target (older targets always equalled maintenance). */
export const maintenanceOf = (t: { kcal: number; maintenance_kcal?: number | null }) => t.maintenance_kcal ?? t.kcal

export interface WeighIn {
  date: LocalDate
  kg: number
}

export interface TrendPoint {
  date: LocalDate
  /** The reading that day, if any. */
  weight: number | null
  trend: number
}

/**
 * Exponentially smoothed weight, one point per day from the first weigh-in to `until`.
 * trend_t = trend_{t−1} + 0.1 × (weight_t − trend_{t−1}); a day without a reading carries the trend forward.
 */
export function trendSeries(weighIns: WeighIn[], until: LocalDate): TrendPoint[] {
  const byDate = new Map(weighIns.map((w) => [w.date, w.kg]))
  const dates = [...byDate.keys()].sort()
  if (!dates.length || dates[0]! > until) return []
  const out: TrendPoint[] = []
  let trend = byDate.get(dates[0]!)!
  for (let d = dates[0]!; d <= until; d = addDays(d, 1)) {
    const w = byDate.get(d) ?? null
    if (w !== null) trend += MAINTENANCE.trendSmoothing * (w - trend)
    out.push({ date: d, weight: w, trend })
  }
  return out
}

/** Trend change over the last 7 days (today's trend minus the trend a week earlier), or null. */
export function weeklyChange(series: TrendPoint[]): number | null {
  if (series.length < 8) return null
  return series.at(-1)!.trend - series.at(-8)!.trend
}

export interface IntakeDay {
  date: LocalDate
  kcal: number
  complete: boolean
}

export interface CheckInInputs {
  windowStart: LocalDate
  windowEnd: LocalDate
  completeDays: number
  weighIns: number
  avgIntake: number
  trendStart: number
  trendEnd: number
  /** Days the trend change is spread over (21 for a full window). */
  trendDays: number
  expenditure: number
  previous: number
}

export type CheckInResult =
  | { ok: true; proposed: number; inputs: CheckInInputs }
  | { ok: false; needFoodDays: number; needWeighIns: number; implausible: number | null }

/**
 * The weekly update over the 21 days ending yesterday (today is never complete):
 *   expenditure = average intake on complete days − (trend_end − trend_start) × 7700 / N
 *   new = old + clamp(0.5 × (expenditure − old), −150, 150), rounded to 10 kcal.
 * Runs only with ≥ 14 complete food days and ≥ 10 weigh-ins in the window, and only if the
 * measured expenditure is between 1,200 and 4,500 kcal. If the first weigh-in falls inside the
 * window, the trend change is spread over the days it covers rather than all 21.
 */
export function weeklyCheckIn(a: { previous: number; intake: IntakeDay[]; weighIns: WeighIn[]; today: LocalDate }): CheckInResult {
  const M = MAINTENANCE
  const windowEnd = addDays(a.today, -1)
  const windowStart = addDays(windowEnd, -(M.windowDays - 1))
  const inWindow = (d: LocalDate) => d >= windowStart && d <= windowEnd

  const complete = a.intake.filter((d) => d.complete && inWindow(d.date))
  const weighIns = a.weighIns.filter((w) => inWindow(w.date)).length
  const needFoodDays = Math.max(0, M.minCompleteFoodDays - complete.length)
  const needWeighIns = Math.max(0, M.minWeighIns - weighIns)
  if (needFoodDays || needWeighIns) return { ok: false, needFoodDays, needWeighIns, implausible: null }

  const series = trendSeries(a.weighIns, windowEnd).filter((p) => p.date >= windowStart)
  const first = series[0]!
  const trendStart = first.trend
  const trendEnd = series.at(-1)!.trend
  const trendDays = daysBetween(first.date, windowEnd) + 1
  const avgIntake = complete.reduce((s, d) => s + d.kcal, 0) / complete.length
  const expenditure = avgIntake - ((trendEnd - trendStart) * M.kcalPerKg) / trendDays

  if (expenditure < M.minPlausibleKcal || expenditure > M.maxPlausibleKcal)
    return { ok: false, needFoodDays: 0, needWeighIns: 0, implausible: expenditure }

  const step = Math.max(-M.weeklyCapKcal, Math.min(M.weeklyCapKcal, M.stepFraction * (expenditure - a.previous)))
  return {
    ok: true,
    proposed: roundTo(a.previous + step, M.roundToKcal),
    inputs: { windowStart, windowEnd, completeDays: complete.length, weighIns, avgIntake, trendStart, trendEnd, trendDays, expenditure, previous: a.previous },
  }
}

/** The date of the most recent check-in slot (Friday from 18:00) at or before `now`. */
export function checkInSlot(now: Date): LocalDate {
  const today = toLocalDate(now)
  const back = (parseLocalDate(today).getDay() - CHECK_IN.weekday + 7) % 7
  if (back === 0 && now.getHours() >= CHECK_IN.hour) return today
  return addDays(today, -(back === 0 ? 7 : back))
}

/** A check-in is due once a slot has passed since the last one (or onboarding). */
export function checkInDue(now: Date, lastCheckIn: LocalDate | null | undefined): boolean {
  return !lastCheckIn || lastCheckIn < checkInSlot(now)
}
