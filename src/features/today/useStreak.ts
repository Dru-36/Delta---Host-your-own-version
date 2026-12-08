import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import { currentStreak, dayStatuses, longestStreak, type DayStatus } from '../../domain/streak'
import { toLocalDate, type LocalDate } from '../../domain/dates'
import { fitbitTrainedDates, matchWorkouts } from '../../domain/health/fitbitWorkouts'

export interface Streak {
  statuses: Map<LocalDate, DayStatus>
  /** Every day marked rest, including any the weekly cap would ignore. */
  rested: Set<LocalDate>
  current: number
  longest: number
}

/**
 * Trained days come from finished workouts and Fitbit's own workouts of 20 minutes or more (not
 * hidden, not the same as a session); rest days from day_log (rows from before rest_day read as not rest).
 */
export function useStreak(): Streak | undefined {
  return useLiveQuery(async () => {
    const today = toLocalDate()
    const trained = new Set<LocalDate>()
    const sessions = (await db.workout_session.toArray()).filter((s) => s.deleted_at === null && s.finished_at !== null)
    for (const s of sessions) trained.add(toLocalDate(new Date(s.started_at)))
    const workouts = (await db.fitbit_workout.toArray()).filter((w) => w.deleted_at === null)
    for (const d of fitbitTrainedDates(workouts, matchWorkouts(workouts, sessions))) trained.add(d)
    const rested = new Set<LocalDate>()
    for (const d of await db.day_log.toArray()) if (d.deleted_at === null && d.rest_day === true) rested.add(d.date)
    const statuses = dayStatuses(trained, rested, today)
    return { statuses, rested, current: currentStreak(statuses, today), longest: longestStreak(statuses) }
  })
}
