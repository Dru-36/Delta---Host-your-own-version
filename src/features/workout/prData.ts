import { db } from '../../db/db'
import type { Exercise, SessionSet } from '../../db/types'
import { prTimeline, type Metric, type PrKind, type Records } from '../../domain/workout/prs'

export interface PrData {
  /** Records broken by each set. */
  prs: Map<string, PrKind[]>
  /** Number of records broken in each session. */
  perSession: Map<string, number>
  /** Current bests per exercise, with the set holding each. */
  records: Map<string, { records: Records; holders: Partial<Record<Metric, string>> }>
  /** Every set considered, by id (for looking up a record holder's date and values). */
  sets: Map<string, SessionSet & { session_id: string }>
}

/**
 * PRs are never stored: they're recomputed from every completed set of the given exercises
 * (all exercises when omitted), across all sessions that haven't been deleted.
 */
export async function loadPrData(exerciseIds?: string[]): Promise<PrData> {
  const exercises = new Map<string, Exercise>((await db.exercise.toArray()).map((e) => [e.id, e]))
  const ses = (
    exerciseIds ? await db.session_exercise.where('exercise_id').anyOf(exerciseIds).toArray() : await db.session_exercise.toArray()
  ).filter((x) => x.deleted_at === null)
  const sessions = await db.workout_session.bulkGet([...new Set(ses.map((x) => x.session_id))])
  const liveSessions = new Set(sessions.filter((s) => s && s.deleted_at === null).map((s) => s!.id))
  const seById = new Map(ses.filter((x) => liveSessions.has(x.session_id)).map((x) => [x.id, x]))
  const sets = (await db.session_set.where('session_exercise_id').anyOf([...seById.keys()]).toArray()).filter(
    (s) => s.deleted_at === null && s.completed_at !== null,
  )

  const byExercise = new Map<string, (SessionSet & { completed_at: string; session_id: string })[]>()
  const setInfo = new Map<string, SessionSet & { session_id: string }>()
  for (const s of sets) {
    const se = seById.get(s.session_exercise_id)!
    byExercise.set(se.exercise_id, [
      ...(byExercise.get(se.exercise_id) ?? []),
      { ...(s as SessionSet & { completed_at: string }), session_id: se.session_id },
    ])
    setInfo.set(s.id, { ...s, session_id: se.session_id })
  }

  const prs = new Map<string, PrKind[]>()
  const perSession = new Map<string, number>()
  const records = new Map<string, { records: Records; holders: Partial<Record<Metric, string>> }>()
  for (const [exerciseId, list] of byExercise) {
    const tracking = exercises.get(exerciseId)?.tracking_type ?? 'weight_reps'
    const result = prTimeline(list, tracking)
    records.set(exerciseId, { records: result.records, holders: result.holders })
    for (const [setId, kinds] of result.prs) {
      prs.set(setId, kinds)
      const sid = setInfo.get(setId)!.session_id
      perSession.set(sid, (perSession.get(sid) ?? 0) + kinds.length)
    }
  }
  return { prs, perSession, records, sets: setInfo }
}
