// Derived from Pulse's src/core/scoring/sleep.ts (noop's RestScorer and SleepDebt); see NOTICE.
// Sleep need, sleep performance, stages and debt from Google's nightly summary minutes. Changes from
// Pulse: an unstaged night drops the restorative term and a missing SRI drops the consistency term,
// renormalising the rest (sleep review finding 1; Pulse scored missing stages as 0 and imputed 50 %);
// the need floor is 7.5 h from 65 (finding 5); debt carries 80 % a night instead of writing 45 % off
// at once (finding 3).
import { SLEEP } from './config'
import { clamp } from './days'
import type { HealthDayInput } from './types'

export interface SleepNight {
  asleepMin: number
  /** Time in bed (sleep period), minutes, or null. */
  inBedMin: number | null
  /** Asleep ÷ in bed, 0–1, or null. */
  efficiency: number | null
  /** True when Google staged the night (deep, light and REM all present). */
  staged: boolean
  deepMin: number | null
  lightMin: number | null
  remMin: number | null
  awakeMin: number | null
}

const num = (v: number | null | undefined): number | null =>
  v != null && Number.isFinite(v) ? v : null

/** A night's sleep from its row, or null without minutes asleep. */
export function sleepNight(day: HealthDayInput | null | undefined): SleepNight | null {
  const asleepMin = num(day?.sleep_minutes_asleep)
  if (!day || asleepMin == null || asleepMin <= 0) return null
  const awakeMin = num(day.sleep_awake_minutes) ?? num(day.sleep_minutes_awake)
  const inBedMin =
    num(day.sleep_minutes_in_period) ?? (awakeMin != null ? asleepMin + awakeMin : null)
  const pct = num(day.sleep_efficiency_pct)
  const efficiency =
    pct != null
      ? clamp(pct / 100, 0, 1)
      : inBedMin != null && inBedMin > 0
        ? clamp(asleepMin / inBedMin, 0, 1)
        : null
  const deepMin = num(day.sleep_deep_minutes)
  const lightMin = num(day.sleep_light_minutes)
  const remMin = num(day.sleep_rem_minutes)
  const staged =
    deepMin != null && lightMin != null && remMin != null && deepMin + lightMin + remMin > 0
  return { asleepMin, inBedMin, efficiency, staged, deepMin, lightMin, remMin, awakeMin }
}

/** Population need floor for an age. */
export function needFloorHours(age: number | null): number {
  if (age == null || age <= 0) return SLEEP.needFloor.adult
  if (age < 18) return SLEEP.needFloor.under18
  if (age >= 65) return SLEEP.needFloor.from65
  return SLEEP.needFloor.adult
}

/**
 * Personal sleep need: the upper quartile of recent nights' hours asleep, floored at the population
 * need for the age and capped at 9.5 h; the floor itself with fewer than 7 nights.
 */
export function sleepNeedHours(priorAsleepHours: readonly number[], age: number | null): number {
  const floor = needFloorHours(age)
  const xs = priorAsleepHours.filter((h) => h > 0).sort((a, b) => a - b)
  // The age floor is the default need (8 h for adults, as in Pulse).
  if (xs.length < SLEEP.minNeedNights) return Math.min(floor, SLEEP.maxNeedHours)
  const pos = 0.75 * (xs.length - 1)
  const lo = Math.floor(pos)
  const hi = Math.min(lo + 1, xs.length - 1)
  const q = xs[lo]! + (pos - lo) * (xs[hi]! - xs[lo]!)
  return Math.min(Math.max(q, floor), SLEEP.maxNeedHours)
}

export interface SleepPerformance {
  /** 0–100. */
  score: number
  /** Each present component on 0–100, and the weight it got after renormalising. */
  components: {
    key: 'duration' | 'efficiency' | 'restorative' | 'consistency'
    score: number
    weight: number
  }[]
  /** Hours asleep ÷ need, %, uncapped. */
  hoursVsNeedPct: number
  needHours: number
}

/**
 * Sleep performance 0–100: duration against need (0.5), efficiency (0.2), restorative share of deep
 * and REM with a deep-sleep floor (0.2) and regularity (0.1), renormalised over the present terms.
 * @param consistency SRI display / 100 on [0, 1], or null.
 */
export function sleepPerformance(
  night: SleepNight,
  needHours: number,
  consistency: number | null,
): SleepPerformance {
  const w = SLEEP.weights
  const need = Math.max(needHours, 0.1)
  const hoursVsNeedPct = (night.asleepMin / 60 / need) * 100
  const components: SleepPerformance['components'] = [
    { key: 'duration', score: Math.min(100, hoursVsNeedPct), weight: w.duration },
  ]
  if (night.efficiency != null) {
    components.push({
      key: 'efficiency',
      score: clamp(night.efficiency * 100, 0, 100),
      weight: w.efficiency,
    })
  }
  if (night.staged) {
    const deep = night.deepMin ?? 0
    const rem = night.remMin ?? 0
    const share = (deep + rem) / night.asleepMin
    const deepAdequacy = clamp(deep / night.asleepMin / SLEEP.deepShareTarget, 0, 1)
    const deepFactor = SLEEP.deepFloorFactor + (1 - SLEEP.deepFloorFactor) * deepAdequacy
    const restorative = Math.min(100, (share / SLEEP.restorativeTargetShare) * 100) * deepFactor
    components.push({ key: 'restorative', score: restorative, weight: w.restorative })
  }
  if (consistency != null) {
    components.push({
      key: 'consistency',
      score: clamp(consistency * 100, 0, 100),
      weight: w.consistency,
    })
  }
  const total = components.reduce((a, c) => a + c.weight, 0)
  for (const c of components) c.weight /= total
  const score = components.reduce((a, c) => a + c.score * c.weight, 0)
  return { score: Math.round(score * 100) / 100, components, hoursVsNeedPct, needHours: need }
}

export interface SleepStages {
  deepMin: number
  lightMin: number
  remMin: number
  awakeMin: number
  /** Shares of minutes asleep, %. */
  deepPct: number
  lightPct: number
  remPct: number
}

/** Stage minutes and shares, or null for an unstaged night. */
export function sleepStages(night: SleepNight): SleepStages | null {
  if (!night.staged) return null
  const deepMin = night.deepMin ?? 0
  const lightMin = night.lightMin ?? 0
  const remMin = night.remMin ?? 0
  const tst = deepMin + lightMin + remMin
  const pct = (x: number) => (tst > 0 ? (x / tst) * 100 : 0)
  return {
    deepMin,
    lightMin,
    remMin,
    awakeMin: night.awakeMin ?? 0,
    deepPct: pct(deepMin),
    lightPct: pct(lightMin),
    remPct: pct(remMin),
  }
}

/**
 * Sleep debt in minutes after the most recent usable nights (oldest first; null skips a night):
 * debt = max(0, 0.8 × debt + need − slept), cleared below 10 min.
 */
export function sleepDebtMin(asleepMin: readonly (number | null)[], needHours: number): number {
  const needMin = Math.max(needHours, 0) * 60
  const nights = asleepMin
    .filter((m): m is number => m != null && m > 0)
    .slice(-SLEEP.debtWindowNights)
  let debt = 0
  for (const slept of nights) {
    debt = Math.max(0, SLEEP.debtCarry * debt + needMin - slept)
    if (debt < SLEEP.debtClearMin) debt = 0
  }
  return debt
}
