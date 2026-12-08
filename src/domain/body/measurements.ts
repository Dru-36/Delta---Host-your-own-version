import type { LocalDate } from '../dates'

export interface MeasurementReading {
  date: LocalDate
  site: string
  cm: number
}

/** Each site's most recent reading, for pre-filling the sheet. */
export function latestBySite<S extends string>(rows: readonly (MeasurementReading & { site: S })[]): Map<S, { date: LocalDate; cm: number }> {
  const out = new Map<S, { date: LocalDate; cm: number }>()
  for (const r of rows) {
    const had = out.get(r.site)
    if (!had || r.date >= had.date) out.set(r.site, { date: r.date, cm: r.cm })
  }
  return out
}

/** One site's readings from `from` on (everything when null), oldest first. */
export function siteSeries(rows: readonly MeasurementReading[], site: string, from: LocalDate | null): { date: LocalDate; value: number }[] {
  return rows
    .filter((r) => r.site === site && (!from || r.date >= from))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => ({ date: r.date, value: r.cm }))
}

/** Last minus first of a series, or null with fewer than two readings. */
export function seriesChange(points: readonly { value: number }[]): number | null {
  return points.length >= 2 ? Math.round((points.at(-1)!.value - points[0]!.value) * 10) / 10 : null
}
