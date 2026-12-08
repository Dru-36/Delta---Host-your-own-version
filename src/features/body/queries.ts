import { useLiveQuery } from 'dexie-react-hooks'
import type { BodyMeasurement, Profile } from '../../db/types'
import { trendSeries, weeklyChange, type TrendPoint } from '../../domain/body/maintenance'
import { db } from '../../db/db'
import { BODY_FAT, bodyFatNow, type BodyFatNow } from '../../domain/body/bodyFat'
import { addDays, toLocalDate } from '../../domain/dates'
import { getProfile, loadMeasurements, loadWeighIns } from './ops'

/** Every live measurement, oldest first. */
export function useMeasurements(): BodyMeasurement[] | undefined {
  return useLiveQuery(loadMeasurements)
}

export function useProfile(): Profile | null | undefined {
  return useLiveQuery(getProfile)
}

export interface BodyNow {
  series: TrendPoint[]
  /** The reading on the date asked for, if any. */
  weight: number | null
  trend: number | null
  weekChange: number | null
}

/** Trend weight up to `date`, the reading on that date, and the 7-day trend change. */
export function useBody(date: string): BodyNow | undefined {
  return useLiveQuery(async () => {
    const series = trendSeries(await loadWeighIns(), date)
    const last = series.at(-1)
    return {
      series,
      weight: last?.date === date ? last.weight : null,
      trend: last?.trend ?? null,
      weekChange: weeklyChange(series),
    }
  }, [date])
}

/** The latest scale body fat on or within 30 days before `date`, with its change over about a month. */
export function useBodyFat(date: string): BodyFatNow | null | undefined {
  return useLiveQuery(async () => {
    const from = addDays(date, -(BODY_FAT.recentDays + BODY_FAT.compareMaxDays))
    const rows = await db.health_day.where('date').between(from, date, true, true).toArray()
    const readings = rows.flatMap((r) => (r.deleted_at === null && r.body_fat_pct != null ? [{ date: r.date, pct: r.body_fat_pct }] : []))
    return bodyFatNow(readings, date)
  }, [date])
}

/** Everything the Progress › Body chart needs. */
export function useBodyProgress() {
  return useLiveQuery(async () => {
    const today = toLocalDate()
    const weighIns = await loadWeighIns()
    return { today, series: trendSeries(weighIns, today) }
  })
}

/** Dates whose weigh-in comes from a Fitbit-linked scale (no typed one that day), with that day's body fat if read. */
export function useScaleReadings(): Map<string, { fatPct: number | null }> | undefined {
  return useLiveQuery(async () => {
    const scaleDates = new Set((await loadWeighIns()).filter((w) => w.source === 'scale').map((w) => w.date))
    const out = new Map<string, { fatPct: number | null }>()
    for (const d of await db.health_day.toArray())
      if (d.deleted_at === null && scaleDates.has(d.date)) out.set(d.date, { fatPct: d.body_fat_pct ?? null })
    return out
  })
}
