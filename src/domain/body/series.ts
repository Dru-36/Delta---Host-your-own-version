// Chart series for the Progress › Body view. Pure.
import { sumMacros, type Macros } from '../food/portion'
import type { LocalDate } from '../dates'
import { weekStart } from '../workout/series'

export interface DayIntake extends Macros {
  date: LocalDate
}

/** Diary entries summed per date, oldest first. */
export function dailyIntake(entries: (Macros & { date: LocalDate })[]): DayIntake[] {
  const by = new Map<LocalDate, Macros[]>()
  for (const e of entries) by.set(e.date, [...(by.get(e.date) ?? []), e])
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, ms]) => ({ date, ...sumMacros(ms) }))
}

export interface WeekAverage extends Macros {
  /** Monday of the week. */
  week: LocalDate
  /** Days with food logged that week (the averages divide by this). */
  days: number
}

/** Average daily intake per Monday-week, over the days that have food logged. */
export function weeklyAverages(days: DayIntake[]): WeekAverage[] {
  const by = new Map<LocalDate, DayIntake[]>()
  for (const d of days) by.set(weekStart(d.date), [...(by.get(weekStart(d.date)) ?? []), d])
  return [...by.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week, ds]) => {
      const t = sumMacros(ds)
      const n = ds.length
      return { week, days: n, kcal: t.kcal / n, protein_g: t.protein_g / n, carb_g: t.carb_g / n, fat_g: t.fat_g / n }
    })
}

/** The target in force on a date: the latest one effective on or before it. `targets` sorted by effective_date. */
export function targetOn<T extends { effective_date: LocalDate }>(targets: T[], date: LocalDate): T | null {
  let found: T | null = null
  for (const t of targets) {
    if (t.effective_date > date) break
    found = t
  }
  return found
}
