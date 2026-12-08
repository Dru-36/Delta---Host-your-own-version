// Energy: what you ate (the Fitbit food log) against what you burned (Google's total calories), a
// day at a time and over a week, with a check of the week against your weight trend. Pure.
import type { MealKcal } from '../../../worker/healthMap'
import { byDate, mean, shiftDate } from './days'
import type { HealthDayInput } from './types'

export const ENERGY = {
  /** kcal in a kilogram of body weight change. */
  kcalPerKg: 7700,
  /** Days below this many kcal eaten are left out of the weekly check (a partial log). */
  minLoggedKcal: 1000,
  /** The week check needs this many days with both a full food log and burned data. */
  minCheckDays: 5,
  /** Fitbit and the scale "agree" within this many kg over the week. */
  agreeKg: 0.2,
} as const

/** One day's energy. `null` parts mean Google had nothing for them. */
export interface EnergyDay {
  date: string
  /** True for today: burned is "so far" and the balance isn't final. */
  partial: boolean
  /** Eaten, kcal; null when nothing was logged (or the food log isn't allowed yet). */
  eaten: number | null
  /** Burned, kcal (Google's total); null without data. */
  burned: number | null
  /** eaten − burned; null unless both exist. Negative is under. */
  balance: number | null
  /** Burned split: resting = total − active; workouts = that day's Fitbit workout kcal (inside active); other = active − workouts (never below 0). */
  burnedParts: { resting: number; workouts: number; other: number } | null
  meals: MealKcal | null
  macros: { protein: number | null; carb: number | null; fat: number | null } | null
}

export interface EnergyWeekCheck {
  /** Days that counted (full food log and burned data). */
  days: number
  /** Sum of those days' balances ÷ kcalPerKg, kg (negative = loss). */
  impliedKg: number
  /** The weight trend's change over the same span, kg. */
  trendKg: number
  /** 'agree' within agreeKg; otherwise which way Fitbit's numbers are off. */
  verdict: 'agree' | 'burned-high' | 'burned-low'
  /** For the sentence when they disagree: the daily kcal gap that would close it, rounded to 50. */
  gapKcalPerDay: number
}

export interface EnergyWeek {
  /** The 7 days ending on `date`, oldest first. */
  days: EnergyDay[]
  /** Mean balance of the days with a balance; null with none. */
  avgBalance: number | null
  /** Null until minCheckDays qualify and the trend spans the week. */
  check: EnergyWeekCheck | null
}

const num = (v: number | null | undefined): number | null => (v != null && Number.isFinite(v) ? v : null)

const round2 = (x: number): number => {
  const r = Math.round(x * 100) / 100
  return r === 0 ? 0 : r
}

/** The trend on `date`, or the nearest point before it; null when the trend starts later. */
function trendOn(trend: readonly { date: string; trend: number }[], date: string): number | null {
  let best: { date: string; trend: number } | null = null
  for (const p of trend) if (p.date <= date && (!best || p.date > best.date)) best = p
  return best?.trend ?? null
}

/**
 * One day's energy from its health_day row and the kcal of that day's (visible) Fitbit workouts.
 * @param today the local date today, to mark the day partial.
 */
export function energyDay(day: HealthDayInput | null | undefined, date: string, workoutKcal: number, today: string): EnergyDay {
  const total = num(day?.calories_total)
  const active = num(day?.calories_active)
  const burned = total == null ? null : Math.round(total)
  let burnedParts: EnergyDay['burnedParts'] = null
  if (burned != null && active != null) {
    // Active can't exceed the total, so resting is never below 0; the parts add up to burned.
    const act = Math.min(Math.max(Math.round(active), 0), burned)
    const workouts = Math.min(Math.max(Math.round(workoutKcal), 0), act)
    burnedParts = { resting: burned - act, workouts, other: act - workouts }
  }
  const eatenRaw = num(day?.calories_in)
  const eaten = eatenRaw == null ? null : Math.round(eatenRaw)
  return {
    date,
    partial: date === today,
    eaten,
    burned,
    balance: eaten != null && burned != null ? eaten - burned : null,
    burnedParts,
    meals: day?.meals ?? null,
    macros:
      eaten == null
        ? null
        : { protein: num(day?.protein_g), carb: num(day?.carb_g), fat: num(day?.fat_g) },
  }
}

/**
 * The 7 days ending on `date`. The check compares the summed balance of qualifying days with the
 * weight trend's change from the day before the first qualifying day to the last one.
 * @param workoutKcalByDate visible Fitbit workout kcal per date.
 * @param trend Delta's weight trend points (domain/body/maintenance trendSeries), any span covering the week.
 */
export function energyWeek(
  days: readonly HealthDayInput[],
  date: string,
  workoutKcalByDate: Record<string, number>,
  trend: readonly { date: string; trend: number }[],
  today: string,
): EnergyWeek {
  const map = byDate(days)
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = shiftDate(date, i - 6)
    return energyDay(map.get(d), d, workoutKcalByDate[d] ?? 0, today)
  })
  const balances = week.flatMap((d) => (d.balance == null ? [] : [d.balance]))
  const avg = mean(balances)
  return { days: week, avgBalance: avg == null ? null : Math.round(avg), check: weekCheck(week, trend) }
}

/** Fitbit's balance over the week's full days against the weight trend over the same span. */
function weekCheck(
  week: readonly EnergyDay[],
  trend: readonly { date: string; trend: number }[],
): EnergyWeekCheck | null {
  // Today isn't over, and a day under minLoggedKcal is a food log left unfinished.
  const full = week.filter(
    (d) => !d.partial && d.eaten != null && d.eaten >= ENERGY.minLoggedKcal && d.burned != null,
  )
  if (full.length < ENERGY.minCheckDays) return null
  const start = trendOn(trend, shiftDate(full[0]!.date, -1))
  const end = trendOn(trend, full[full.length - 1]!.date)
  if (start == null || end == null) return null
  const impliedKg = round2(full.reduce((a, d) => a + d.balance!, 0) / ENERGY.kcalPerKg)
  const trendKg = round2(end - start)
  const gap = Math.abs(impliedKg - trendKg)
  return {
    days: full.length,
    impliedKg,
    trendKg,
    // Implied below the trend: Fitbit says you lost more than you did, so its burn runs high.
    verdict: gap <= ENERGY.agreeKg + 1e-9 ? 'agree' : impliedKg < trendKg ? 'burned-high' : 'burned-low',
    gapKcalPerDay: Math.round((gap * ENERGY.kcalPerKg) / full.length / 50) * 50,
  }
}

/** Signed kg to 2 dp with a real minus sign: "−0.35", "+0.10", "0.00". */
const signedKg = (kg: number): string => {
  const s = Math.abs(kg).toFixed(2)
  return s === '0.00' ? s : `${kg < 0 ? '−' : '+'}${s}`
}

/** The sentence under the week chart, or null without a check. e.g. "Fitbit’s numbers add up to −0.35 kg this week. Your weight trend moved −0.30 kg, so they agree." */
export function weekCheckSentence(check: EnergyWeekCheck | null): string | null {
  if (!check) return null
  const implied = signedKg(check.impliedKg)
  const moved = signedKg(check.trendKg)
  if (check.verdict === 'agree')
    return `Fitbit’s numbers add up to ${implied} kg this week. Your weight trend moved ${moved} kg, so they agree.`
  const way = check.verdict === 'burned-high' ? 'high' : 'low'
  return `Fitbit’s numbers add up to ${implied} kg this week, but your weight trend moved ${moved} kg. Its burn estimate looks about ${check.gapKcalPerDay} kcal a day ${way}.`
}
