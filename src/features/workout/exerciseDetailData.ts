import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { Exercise, SessionSet, WorkoutSession } from '../../db/types'
import { toLocalDate, type LocalDate } from '../../domain/dates'
import { loadPrData, type PrData } from './prData'

export interface ExerciseHistoryEntry {
  session: WorkoutSession
  date: LocalDate
  note: string | null
  sets: SessionSet[]
}

export interface ExerciseDetail {
  exercise: Exercise
  /** Finished sessions that included this exercise, newest first. */
  history: ExerciseHistoryEntry[]
  pr: PrData
}

export function useExerciseDetail(id: string | undefined): ExerciseDetail | null | undefined {
  return useLiveQuery(async () => {
    if (!id) return null
    const exercise = await db.exercise.get(id)
    if (!exercise || exercise.deleted_at) return null
    const ses = (await db.session_exercise.where('exercise_id').equals(id).toArray()).filter((x) => x.deleted_at === null)
    const sessions = await db.workout_session.bulkGet(ses.map((x) => x.session_id))
    const history: ExerciseHistoryEntry[] = []
    for (const [i, se] of ses.entries()) {
      const session = sessions[i]
      if (!session || session.deleted_at || !session.finished_at) continue
      const sets = (await db.session_set.where('session_exercise_id').equals(se.id).toArray())
        .filter((s) => s.deleted_at === null && s.completed_at !== null)
        .sort((a, b) => a.set_number - b.set_number)
      if (sets.length) history.push({ session, date: toLocalDate(new Date(session.started_at)), note: se.note, sets })
    }
    history.sort((a, b) => b.session.started_at.localeCompare(a.session.started_at))
    return { exercise, history, pr: await loadPrData([id]) }
  }, [id])
}
