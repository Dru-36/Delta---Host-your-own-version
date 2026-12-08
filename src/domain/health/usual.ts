import { addDays, type LocalDate } from '../dates'
import type { HealthDayInput } from './types'

/** What "your usual" means on the detail screens: the mean of the 30 days before the day. */
export const USUAL = {
  days: 30,
  /** Fewer readings than this and there is no usual yet. */
  minReadings: 5,
  /** Within this share of the usual reads as level (no arrow). */
  levelShare: 0.03,
} as const

/** Mean of `pick` over the `USUAL.days` days before `date` (not counting it), or null with too few readings. */
export function usualOf(days: HealthDayInput[], date: LocalDate, pick: (d: HealthDayInput) => number | null | undefined): number | null {
  const from = addDays(date, -USUAL.days)
  const values: number[] = []
  for (const d of days) {
    if (d.date < from || d.date >= date) continue
    const v = pick(d)
    if (v != null && Number.isFinite(v)) values.push(v)
  }
  return values.length < USUAL.minReadings ? null : values.reduce((a, v) => a + v, 0) / values.length
}

/** Mean of a per-date map over the 30 days before `date`, counting days without an entry as 0 (e.g. lifting minutes). */
export function usualPerDay(byDate: Record<string, number>, date: LocalDate): number {
  let sum = 0
  for (let i = 1; i <= USUAL.days; i++) sum += byDate[addDays(date, -i)] ?? 0
  return sum / USUAL.days
}

export type Trend = 'up' | 'down' | 'level'

/** Up, down or level against the usual; level within 3 % of it (or an absolute `tolerance`, for values near zero). */
export function trendVs(value: number | null, usual: number | null, tolerance?: number): Trend | null {
  if (value == null || usual == null) return null
  const band = tolerance ?? Math.abs(usual) * USUAL.levelShare
  return value > usual + band ? 'up' : value < usual - band ? 'down' : 'level'
}

/** Sleep's three-step rating, WHOOP style. Thresholds are each factor's lower bounds for Sufficient and Optimal. */
export const SLEEP_RATING = {
  hoursVsNeed: [70, 90],
  consistency: [60, 80],
  efficiency: [80, 90],
  restorative: [30, 40],
} as const

export type Rating = 'low' | 'sufficient' | 'optimal'

export function rate(kind: keyof typeof SLEEP_RATING, value: number | null): Rating | null {
  if (value == null) return null
  const [ok, best] = SLEEP_RATING[kind]
  return value >= best ? 'optimal' : value >= ok ? 'sufficient' : 'low'
}
