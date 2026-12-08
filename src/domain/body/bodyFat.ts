// Body fat from a Fitbit-linked scale for the Weight tile: the latest reading and its change over
// about a month. Pure.
import { addDays, type LocalDate } from '../dates'

export const BODY_FAT = {
  /** A reading older than this many days before the date isn't shown. */
  recentDays: 30,
  /**
   * The comparison reading is the latest one 25–35 days before the latest reading. Without one
   * there is no change line: "this month" should mean about a month, not whatever is oldest.
   */
  compareMinDays: 25,
  compareMaxDays: 35,
  /** A change smaller than this many percentage points reads as the same. */
  sameWithin: 0.05,
} as const

export interface BodyFatReading {
  date: LocalDate
  pct: number
}

export interface BodyFatNow {
  pct: number
  date: LocalDate
  /** Percentage points against about a month earlier, one decimal; null without a reading then. */
  change: number | null
}

const valid = (r: BodyFatReading) => Number.isFinite(r.pct) && r.pct > 0 && r.pct < 100

/** The latest reading on or within 30 days before `date`, and its change over about a month. */
export function bodyFatNow(readings: readonly BodyFatReading[], date: LocalDate): BodyFatNow | null {
  const usable = readings.filter((r) => valid(r) && r.date <= date).sort((a, b) => a.date.localeCompare(b.date))
  const latest = usable.at(-1)
  if (!latest || latest.date < addDays(date, -BODY_FAT.recentDays)) return null
  const from = addDays(latest.date, -BODY_FAT.compareMaxDays)
  const to = addDays(latest.date, -BODY_FAT.compareMinDays)
  const earlier = usable.filter((r) => r.date >= from && r.date <= to).at(-1)
  let change: number | null = null
  if (earlier) {
    const d = Math.round((latest.pct - earlier.pct) * 10) / 10
    change = Math.abs(d) < BODY_FAT.sameWithin ? 0 : d
  }
  return { pct: Math.round(latest.pct * 10) / 10, date: latest.date, change }
}
