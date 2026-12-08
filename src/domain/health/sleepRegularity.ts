// Derived from Pulse's src/core/algorithms/sleepRegularity.ts; see NOTICE.
// The Sleep Regularity Index (Phillips et al. 2017): each minute of a 7-day noon-to-noon window is
// asleep or awake, and SRI = −100 + 200 × P(same state at t and t + 24 h), over pairs of covered days.
// Changes from Pulse: sessions come from each row's sleep_start/sleep_end on their own wall clock; a
// day is covered when its row has a sleep session (no heart-rate wear data here); and at least
// SRI.minCoveredDays covered days are needed.
import { SRI } from './config'
import { byDate, epochDay, shiftDate, wallClockMinutes } from './days'
import type { HealthDayInput } from './types'

const MIN_PER_DAY = 1440

/** A sleep interval in wall-clock minutes since 1970. */
export interface SleepInterval {
  start: number
  end: number
}

/**
 * SRI on [−100, 100], or null when no pair of consecutive covered days exists.
 * @param windowStart wall-clock minute where the first day starts (noon).
 * @param covered one flag per day; an uncovered day's pairs are skipped rather than read as awake.
 */
export function sleepRegularityIndex(
  sessions: readonly SleepInterval[],
  windowStart: number,
  covered: readonly boolean[],
): number | null {
  const n = covered.length * MIN_PER_DAY
  const asleep = new Uint8Array(n)
  const minute = (t: number) => Math.min(n, Math.max(0, Math.ceil(t - windowStart)))
  for (const s of sessions) if (s.end > s.start) asleep.fill(1, minute(s.start), minute(s.end))
  let same = 0
  let pairs = 0
  for (let d = 0; d + 1 < covered.length; d++) {
    if (!covered[d] || !covered[d + 1]) continue
    for (let m = d * MIN_PER_DAY; m < (d + 1) * MIN_PER_DAY; m++) {
      pairs++
      if (asleep[m] === asleep[m + MIN_PER_DAY]) same++
    }
  }
  return pairs === 0 ? null : -100 + (200 * same) / pairs
}

const interval = (d: HealthDayInput | undefined): SleepInterval | null => {
  const start = wallClockMinutes(d?.sleep_start ?? null)
  const end = wallClockMinutes(d?.sleep_end ?? null)
  return start != null && end != null && end > start ? { start, end } : null
}

export interface Regularity {
  /** Raw SRI, −100 to 100. */
  sri: number
  /** max(0, SRI), the 0–100 value to show. */
  display: number
  coveredDays: number
}

/**
 * SRI over the 7 noon-to-noon days ending at noon on `date` (so the last night is the one ending on
 * `date`), or null with fewer than SRI.minCoveredDays nights.
 */
export function regularityFor(
  days: readonly HealthDayInput[] | Map<string, HealthDayInput>,
  date: string,
): Regularity | null {
  const map = days instanceof Map ? days : byDate(days)
  const n = SRI.windowDays
  const windowStart = epochDay(shiftDate(date, -n)) * MIN_PER_DAY + MIN_PER_DAY / 2
  const sessions: SleepInterval[] = []
  const covered: boolean[] = []
  // Day d runs noon(date − n + d) → noon(date − n + d + 1): the night ending on date − n + d + 1.
  for (let d = 0; d < n; d++) {
    const iv = interval(map.get(shiftDate(date, -n + d + 1)))
    covered.push(iv != null)
    if (iv) sessions.push(iv)
  }
  const coveredDays = covered.filter(Boolean).length
  if (coveredDays < SRI.minCoveredDays) return null
  const sri = sleepRegularityIndex(sessions, windowStart, covered)
  return sri == null ? null : { sri, display: Math.max(0, sri), coveredDays }
}

/** The SRI on [0, 1] for sleep performance's consistency term. */
export const sriConsistency = (r: Regularity | null): number | null =>
  r == null ? null : r.display / 100
