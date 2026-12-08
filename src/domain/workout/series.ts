import type { TrackingType } from '../../db/types'
import { MUSCLES } from '../config'
import { addDays, parseLocalDate, toLocalDate, type LocalDate } from '../dates'
import { e1rm } from './e1rm'
import { isWarmup, type SetValues } from './sets'
import { setVolume } from './volume'

export type Range = '1M' | '3M' | '1Y' | 'ALL'

/** First date included in a range ending today; null means everything. */
export function rangeStart(range: Range, today: LocalDate): LocalDate | null {
  if (range === 'ALL') return null
  const d = parseLocalDate(today)
  if (range === '1M') d.setMonth(d.getMonth() - 1)
  if (range === '3M') d.setMonth(d.getMonth() - 3)
  if (range === '1Y') d.setFullYear(d.getFullYear() - 1)
  return toLocalDate(d)
}

export function inRange<T extends { date: LocalDate }>(points: T[], range: Range, today: LocalDate): T[] {
  const start = rangeStart(range, today)
  return start ? points.filter((p) => p.date >= start) : points
}

/** Monday of the week containing `date`. */
export function weekStart(date: LocalDate): LocalDate {
  const dow = parseLocalDate(date).getDay() // 0 = Sunday
  return addDays(date, -((dow + 6) % 7))
}

export interface SessionSets {
  date: LocalDate
  sets: SetValues[]
}

export interface ExercisePoint {
  date: LocalDate
  /** Best estimated 1RM that session (weight & reps only). */
  e1rm: number | null
  /** Heaviest working set (weight & reps), or most added kg (bodyweight). */
  topWeight: number | null
  volume: number
  /** Most reps in one working set. */
  topReps: number | null
  distanceKm: number | null
  durationSeconds: number | null
  /** Minutes per km for the session's cardio totals. */
  paceMinPerKm: number | null
}

const maxOf = (vals: (number | null)[]) => {
  const v = vals.filter((x): x is number => x !== null)
  return v.length ? Math.max(...v) : null
}

/** One point per session that had working sets of this exercise, oldest first. */
export function exerciseSeries(sessions: SessionSets[], tracking: TrackingType): ExercisePoint[] {
  return sessions
    .map(({ date, sets }) => {
      const working = sets.filter((s) => !isWarmup(s))
      const distance = working.reduce((t, s) => t + (s.distance_km ?? 0), 0)
      const duration = working.reduce((t, s) => t + (s.duration_seconds ?? 0), 0)
      return {
        date,
        working: working.length,
        point: {
          date,
          e1rm: tracking === 'weight_reps' ? maxOf(working.map((s) => e1rm(s.weight_kg, s.reps))) : null,
          topWeight: tracking === 'cardio' ? null : maxOf(working.map((s) => (s.reps ? s.weight_kg : null))),
          volume: working.reduce((t, s) => t + setVolume(s, tracking), 0),
          topReps: tracking === 'cardio' ? null : maxOf(working.map((s) => s.reps)),
          distanceKm: tracking === 'cardio' && distance > 0 ? distance : null,
          durationSeconds: tracking === 'cardio' && duration > 0 ? duration : null,
          paceMinPerKm: tracking === 'cardio' && distance > 0 && duration > 0 ? duration / 60 / distance : null,
        },
      }
    })
    .filter((x) => x.working > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((x) => x.point)
}

export interface WeeklyMuscleRow {
  week: LocalDate
  /** Working sets credited to each muscle (a secondary muscle gets a share, see muscleCredit). */
  counts: Record<string, number>
  /** Per muscle, the exercises that fed it and the sets each credited, most first. */
  exercises: Record<string, { name: string; sets: number }[]>
  /** Working sets actually done that week, each counted once. */
  total: number
}

export interface MuscleEntry {
  date: LocalDate
  exercise: { name: string; primary_muscle: string; secondary_muscles: readonly string[] }
  sets: SetValues[]
}

/** Working sets per muscle per week (weeks start Monday), secondary muscles weighted, oldest first. */
export function weeklyMuscleSets(entries: MuscleEntry[]): WeeklyMuscleRow[] {
  const weeks = new Map<LocalDate, { counts: Record<string, number>; by: Map<string, Map<string, number>>; total: number }>()
  for (const e of entries) {
    const n = e.sets.filter((s) => !isWarmup(s)).length
    if (!n) continue
    const w = weekStart(e.date)
    const row = weeks.get(w) ?? { counts: {} as Record<string, number>, by: new Map<string, Map<string, number>>(), total: 0 }
    row.total += n
    for (const [m, credit] of muscleCredit(e.exercise, n)) {
      row.counts[m] = (row.counts[m] ?? 0) + credit
      const names = row.by.get(m) ?? new Map<string, number>()
      names.set(e.exercise.name, (names.get(e.exercise.name) ?? 0) + credit)
      row.by.set(m, names)
    }
    weeks.set(w, row)
  }
  return [...weeks.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week, r]) => ({
      week,
      counts: r.counts,
      exercises: Object.fromEntries(
        [...r.by].map(([m, names]) => [m, [...names].map(([name, sets]) => ({ name, sets })).sort((a, b) => b.sets - a.sets || a.name.localeCompare(b.name))]),
      ),
      total: r.total,
    }))
}

/**
 * Working sets credited to each muscle an exercise trains: all of them to the primary muscle and
 * a share to each secondary, so totals aren't driven only by the main mover.
 */
export function muscleCredit(
  ex: { primary_muscle: string; secondary_muscles: readonly string[] },
  workingSets: number,
): [muscle: string, sets: number][] {
  if (workingSets <= 0) return []
  const out: [string, number][] = ex.primary_muscle ? [[ex.primary_muscle, workingSets]] : []
  for (const m of new Set(ex.secondary_muscles))
    if (m && m !== ex.primary_muscle) out.push([m, workingSets * MUSCLES.secondaryWeight])
  return out
}

export interface LiftSession {
  exerciseId: string
  tracking: TrackingType
  date: LocalDate
  sets: SetValues[]
}

/**
 * The `n` weight-and-reps lifts with the most working sets from `from` on (everything when null),
 * ties to the one trained most recently. Bodyweight and cardio are left out: an estimated 1RM
 * needs a load. Lifts with no set inside the 1–12 rep range Epley trusts are left out too.
 */
export function mostTrainedLifts(entries: LiftSession[], from: LocalDate | null, n = 3): string[] {
  const tally = new Map<string, { sets: number; last: LocalDate; estimable: boolean }>()
  for (const e of entries) {
    if (e.tracking !== 'weight_reps' || (from && e.date < from)) continue
    const working = e.sets.filter((s) => !isWarmup(s))
    if (!working.length) continue
    const t = tally.get(e.exerciseId) ?? { sets: 0, last: e.date, estimable: false }
    t.sets += working.length
    if (e.date > t.last) t.last = e.date
    t.estimable ||= working.some((s) => e1rm(s.weight_kg, s.reps) !== null)
    tally.set(e.exerciseId, t)
  }
  return [...tally]
    .filter(([, t]) => t.estimable)
    .sort(([, a], [, b]) => b.sets - a.sets || b.last.localeCompare(a.last))
    .slice(0, n)
    .map(([id]) => id)
}

/**
 * Working-set volume (kg × reps; bodyweight counts added load, cardio none) per week, from the
 * first week with any to `until`'s week, including empty weeks, oldest first.
 */
export function weeklyVolume(entries: LiftSession[], until?: LocalDate): { week: LocalDate; volume: number }[] {
  const totals = new Map<LocalDate, number>()
  for (const e of entries) {
    const v = e.sets.reduce((t, s) => t + setVolume(s, e.tracking), 0)
    if (v > 0) totals.set(weekStart(e.date), (totals.get(weekStart(e.date)) ?? 0) + v)
  }
  if (!totals.size) return []
  const weeks = [...totals.keys()].sort()
  const last = until && weekStart(until) > weeks.at(-1)! ? weekStart(until) : weeks.at(-1)!
  const out = []
  for (let w = weeks[0]!; w <= last; w = addDays(w, 7)) out.push({ week: w, volume: totals.get(w) ?? 0 })
  return out
}

/**
 * Sessions per week from the first session's week to `until`'s week (or the last
 * session's), including empty weeks, oldest first.
 */
export function weeklySessions(dates: LocalDate[], until?: LocalDate): { week: LocalDate; sessions: number }[] {
  if (!dates.length) return []
  const counts = new Map<LocalDate, number>()
  for (const d of dates) counts.set(weekStart(d), (counts.get(weekStart(d)) ?? 0) + 1)
  const weeks = [...counts.keys()].sort()
  const last = until && weekStart(until) > weeks[weeks.length - 1]! ? weekStart(until) : weeks[weeks.length - 1]!
  const out = []
  for (let w = weeks[0]!; w <= last; w = addDays(w, 7)) out.push({ week: w, sessions: counts.get(w) ?? 0 })
  return out
}
