import { addDays, shortDate, toLocalDate, type LocalDate } from '../../domain/dates'
import type { FitbitWorkout } from '../../db/types'
import { matchWorkouts } from '../../domain/health/fitbitWorkouts'
import { mondayOf } from '../today/rhythm'

export interface HistoryWeek<T> {
  monday: LocalDate
  /** "This week", "Last week", else the Monday-to-Sunday span ("12 Oct – 18 Oct"). */
  label: string
  items: T[]
}

/** Workouts (newest first) grouped by their Monday-first week, keeping that order. */
export function groupByWeek<T>(
  items: T[],
  today: LocalDate = toLocalDate(),
  dateOf: (item: T) => LocalDate = (item) => toLocalDate(new Date((item as { session: { started_at: string } }).session.started_at)),
): HistoryWeek<T>[] {
  const thisWeek = mondayOf(today)
  const lastWeek = addDays(thisWeek, -7)
  const out: HistoryWeek<T>[] = []
  for (const item of items) {
    const monday = mondayOf(dateOf(item))
    let week = out.at(-1)
    if (week?.monday !== monday) {
      const label = monday === thisWeek ? 'This week' : monday === lastWeek ? 'Last week' : `${shortDate(monday)} – ${shortDate(addDays(monday, 6))}`
      out.push((week = { monday, label, items: [] }))
    }
    week.items.push(item)
  }
  return out
}

/** A row in History: a finished Delta session, or a workout only Fitbit recorded. */
export type HistoryEntry<S> =
  | { kind: 'session'; at: string; date: LocalDate; summary: S; /** Average heart rate from a matched Fitbit workout. */ avgHr: number | null }
  | { kind: 'fitbit'; at: string; date: LocalDate; workout: FitbitWorkout }

/**
 * Sessions plus the visible Fitbit workouts that no session already covers, newest first. A
 * session's matched workout adds its average heart rate instead of a second row.
 */
export function mergeHistory<S extends { session: { id: string; started_at: string; finished_at: string | null } }>(
  sessions: readonly S[],
  workouts: readonly FitbitWorkout[],
): HistoryEntry<S>[] {
  const visible = workouts.filter((w) => !w.hidden)
  const matched = matchWorkouts(visible, sessions.map((s) => s.session))
  const hrBySession = new Map<string, number | null>()
  for (const w of visible) {
    const sid = matched.get(w.id)
    if (sid) hrBySession.set(sid, w.avg_hr)
  }
  const out: HistoryEntry<S>[] = [
    ...sessions.map((s): HistoryEntry<S> => ({
      kind: 'session',
      at: s.session.started_at,
      date: toLocalDate(new Date(s.session.started_at)),
      summary: s,
      avgHr: hrBySession.get(s.session.id) ?? null,
    })),
    ...visible.filter((w) => !matched.has(w.id)).map((w): HistoryEntry<S> => ({ kind: 'fitbit', at: w.start_time, date: w.date, workout: w })),
  ]
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
}
