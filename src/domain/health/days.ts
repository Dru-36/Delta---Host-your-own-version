// Calendar helpers for the health scoring. Dates are YYYY-MM-DD; arithmetic is on UTC epoch days, so
// it never shifts with the phone's time zone.
import type { HealthDayInput } from './types'

const DAY_MS = 86_400_000

/** Days since 1970-01-01, or NaN for a malformed date. */
export function epochDay(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!m) return NaN
  return Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS)
}

export const dateOfEpochDay = (day: number): string =>
  new Date(day * DAY_MS).toISOString().slice(0, 10)

export const shiftDate = (date: string, days: number): string =>
  dateOfEpochDay(epochDay(date) + days)

/** 0 = Sunday … 6 = Saturday. */
export const weekdayOfDate = (date: string): number => new Date(epochDay(date) * DAY_MS).getUTCDay()

/**
 * Minutes since 1970-01-01 00:00 on the timestamp's own wall clock: the offset in the string is kept as
 * local time rather than converted, so 23:10+01:00 is 23:10. That is what sleep regularity and bedtimes
 * are about. A Z timestamp reads as UTC wall clock.
 */
export function wallClockMinutes(iso: string | null): number | null {
  if (!iso) return null
  const m =
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/.exec(
      iso,
    )
  if (!m) return null
  const ms = Date.UTC(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4]),
    Number(m[5]),
    Number(m[6] ?? 0),
  )
  return Number.isFinite(ms) ? ms / 60_000 : null
}

/** Rows by date; a later duplicate wins. */
export function byDate(days: readonly HealthDayInput[]): Map<string, HealthDayInput> {
  const map = new Map<string, HealthDayInput>()
  for (const d of days) if (Number.isFinite(epochDay(d.date))) map.set(d.date, d)
  return map
}

/** The `n` calendar days before `date`, oldest first; a date without a row is null. */
export function priorDays(
  map: Map<string, HealthDayInput>,
  date: string,
  n: number,
): (HealthDayInput | null)[] {
  const end = epochDay(date)
  const out: (HealthDayInput | null)[] = []
  for (let d = end - n; d < end; d++) out.push(map.get(dateOfEpochDay(d)) ?? null)
  return out
}

/** Calendar days from the earliest row to `date` (exclusive), capped at `max`. */
export function historyLength(map: Map<string, HealthDayInput>, date: string, max: number): number {
  let first = Infinity
  for (const d of map.keys()) first = Math.min(first, epochDay(d))
  if (!Number.isFinite(first)) return 0
  return Math.max(0, Math.min(max, epochDay(date) - first))
}

/** Age in years (fractional) on `date`, or null. */
export function ageOn(dateOfBirth: string | null, date: string): number | null {
  if (!dateOfBirth) return null
  const a = epochDay(dateOfBirth)
  const b = epochDay(date)
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null
  return (b - a) / 365.2425
}

export const median = (xs: number[]): number | null => {
  if (xs.length === 0) return null
  const s = [...xs].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2
}

export const mean = (xs: number[]): number | null =>
  xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length

export const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x))

/** Round half away from zero, with no −0. */
export function roundHalfAway(x: number): number {
  const r = x < 0 ? -Math.round(-x) : Math.round(x)
  return r === 0 ? 0 : r
}
