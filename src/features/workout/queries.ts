import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { Exercise, ProgressionRule, Routine, RoutineExercise, SessionExercise, SessionSet, WorkoutSession } from '../../db/types'
import { setVolume } from '../../domain/workout/volume'
import type { PrKind } from '../../domain/workout/prs'
import { KEYPAD, STALL } from '../../domain/config'
import { detectStall, type Stall } from '../../domain/workout/stall'
import { buildFinishSummary, type FinishSummary, type SummarySession } from '../../domain/workout/summary'
import { lastPerformance, recentPerformances } from './ops'
import { loadPrData } from './prData'

const live = <T extends { deleted_at: string | null }>(r: T) => r.deleted_at === null

export function useExercises(): Exercise[] | undefined {
  return useLiveQuery(async () => (await db.exercise.toArray()).filter(live).sort((a, b) => a.name.localeCompare(b.name)))
}

/** Ids of the common exercises, ranked first in search results. */
export function usePopularExerciseIds(): Set<string> {
  return useLiveQuery(async () => new Set(((await db.meta.get('popular-exercises'))?.value as string[]) ?? []), [], new Set<string>())
}

export function useExerciseMap(): Map<string, Exercise> | undefined {
  return useLiveQuery(async () => new Map((await db.exercise.toArray()).map((e) => [e.id, e])))
}

/** Exercise ids by most recent use, for the "Recent" list in the picker. */
export function useRecentExerciseIds(limit = 15): string[] {
  return (
    useLiveQuery(async () => {
      const ses = (await db.session_exercise.toArray())
        .filter(live)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
      return [...new Set(ses.map((s) => s.exercise_id))].slice(0, limit)
    }) ?? []
  )
}

export function useRoutines(): Routine[] | undefined {
  return useLiveQuery(async () => (await db.routine.toArray()).filter(live).sort((a, b) => a.sort_order - b.sort_order))
}

export interface RoutineDetail {
  routine: Routine
  items: { re: RoutineExercise; exercise: Exercise | undefined }[]
}

export function useRoutine(id: string | undefined): RoutineDetail | null | undefined {
  return useLiveQuery(async () => {
    if (!id) return null
    const routine = await db.routine.get(id)
    if (!routine || routine.deleted_at) return null
    const res = (await db.routine_exercise.where('routine_id').equals(id).toArray()).filter(live).sort((a, b) => a.sort_order - b.sort_order)
    const exercises = await db.exercise.bulkGet(res.map((r) => r.exercise_id))
    return { routine, items: res.map((re, i) => ({ re, exercise: exercises[i] })) }
  }, [id])
}

/** Exercise counts per routine, for the routine list. */
export function useRoutineExerciseCounts(): Map<string, number> {
  return (
    useLiveQuery(async () => {
      const counts = new Map<string, number>()
      for (const re of (await db.routine_exercise.toArray()).filter(live))
        counts.set(re.routine_id, (counts.get(re.routine_id) ?? 0) + 1)
      return counts
    }) ?? new Map()
  )
}

export interface SessionItem {
  se: SessionExercise
  exercise: Exercise | undefined
  sets: SessionSet[]
  /** Last finished session's completed sets and note for this exercise. */
  last: { sets: SessionSet[]; note: string | null } | null
  /** Set while the workout is live and this lift has stopped improving. */
  stall: Stall | null
}

export interface SessionDetail {
  session: WorkoutSession
  routine: Routine | undefined
  items: SessionItem[]
  /** Planned sets by exercise id, when started from a routine. Used as a fallback hint. */
  plan: Map<string, RoutineExercise['planned_sets']>
  /** Each exercise's progression rule from the routine, by exercise id. */
  rules: Map<string, ProgressionRule | null>
  /** Records broken by this session's sets. */
  prs: Map<string, PrKind[]>
}

export function useSession(id: string | undefined): SessionDetail | null | undefined {
  return useLiveQuery(async () => {
    if (!id) return null
    const session = await db.workout_session.get(id)
    if (!session || session.deleted_at) return null
    const ses = (await db.session_exercise.where('session_id').equals(id).toArray()).filter(live).sort((a, b) => a.sort_order - b.sort_order)
    const exercises = await db.exercise.bulkGet(ses.map((s) => s.exercise_id))
    const allSets = (await db.session_set.where('session_exercise_id').anyOf(ses.map((s) => s.id)).toArray()).filter(live)
    const items: SessionItem[] = []
    for (const [i, se] of ses.entries()) {
      const last = session.finished_at ? null : await lastPerformance(se.exercise_id, id)
      const stall =
        session.finished_at || exercises[i]?.tracking_type !== 'weight_reps'
          ? null
          : detectStall(await recentPerformances(se.exercise_id, STALL.sessions * 2, id), KEYPAD.weightStepKg)
      items.push({
        se,
        exercise: exercises[i],
        sets: allSets.filter((s) => s.session_exercise_id === se.id).sort((a, b) => a.set_number - b.set_number),
        last: last ? { sets: last.sets, note: last.sessionExercise.note } : null,
        stall,
      })
    }
    const routine = session.routine_id ? await db.routine.get(session.routine_id) : undefined
    const plan = new Map<string, RoutineExercise['planned_sets']>()
    const rules = new Map<string, ProgressionRule | null>()
    if (routine) {
      for (const re of (await db.routine_exercise.where('routine_id').equals(routine.id).toArray()).filter(live))
        if (!plan.has(re.exercise_id)) {
          plan.set(re.exercise_id, re.planned_sets)
          rules.set(re.exercise_id, re.progression ?? null)
        }
    }
    const { prs } = await loadPrData([...new Set(ses.map((s) => s.exercise_id))])
    return { session, routine, items, plan, rules, prs }
  }, [id])
}

export interface SessionSummary {
  session: WorkoutSession
  title: string
  durationMs: number
  volume: number
  sets: number
  exercises: number
  prs: number
}

/** Finished sessions, newest first, with duration, volume and set count. */
export function useSessionHistory(): SessionSummary[] | undefined {
  return useLiveQuery(async () => {
    const sessions = (await db.workout_session.orderBy('started_at').reverse().toArray()).filter(
      (s) => live(s) && s.finished_at !== null,
    )
    const ses = (await db.session_exercise.toArray()).filter(live)
    const sets = (await db.session_set.toArray()).filter((s) => live(s) && s.completed_at !== null)
    const exercises = new Map((await db.exercise.toArray()).map((e) => [e.id, e]))
    const routines = new Map((await db.routine.toArray()).map((r) => [r.id, r]))
    const { perSession } = await loadPrData()
    const setsBySe = new Map<string, SessionSet[]>()
    for (const s of sets) setsBySe.set(s.session_exercise_id, [...(setsBySe.get(s.session_exercise_id) ?? []), s])
    const sesBySession = new Map<string, SessionExercise[]>()
    for (const se of ses) sesBySession.set(se.session_id, [...(sesBySession.get(se.session_id) ?? []), se])

    return sessions.map((session) => {
      let volume = 0
      let setCount = 0
      const mine = sesBySession.get(session.id) ?? []
      for (const se of mine) {
        const tracking = exercises.get(se.exercise_id)?.tracking_type ?? 'weight_reps'
        for (const s of setsBySe.get(se.id) ?? []) {
          volume += setVolume(s, tracking)
          setCount++
        }
      }
      return {
        session,
        title: (session.routine_id && routines.get(session.routine_id)?.name) || 'Workout',
        durationMs: Date.parse(session.finished_at!) - Date.parse(session.started_at),
        volume,
        sets: setCount,
        exercises: mine.length,
        prs: perSession.get(session.id) ?? 0,
      }
    })
  })
}

export interface FinishSummaryDetail {
  session: WorkoutSession
  routine: Routine | undefined
  summary: FinishSummary
}

/** The finish summary for a session, compared with the rest of the (live) history. */
export function useFinishSummary(id: string | undefined): FinishSummaryDetail | null | undefined {
  return useLiveQuery(async () => {
    if (!id) return null
    const session = await db.workout_session.get(id)
    if (!session || session.deleted_at) return null
    const sessions = (await db.workout_session.toArray()).filter((s) => live(s) && s.id !== id && s.finished_at !== null)
    const exercises = new Map((await db.exercise.toArray()).map((e) => [e.id, e]))
    const setsBySe = new Map<string, SessionSet[]>()
    for (const s of (await db.session_set.toArray()).filter(live))
      setsBySe.set(s.session_exercise_id, [...(setsBySe.get(s.session_exercise_id) ?? []), s])
    const sesBySession = new Map<string, SessionExercise[]>()
    for (const se of (await db.session_exercise.toArray()).filter(live))
      sesBySession.set(se.session_id, [...(sesBySession.get(se.session_id) ?? []), se])

    const withItems = (s: WorkoutSession): SummarySession => ({
      ...s,
      items: (sesBySession.get(s.id) ?? [])
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((se) => ({
          exercise_id: se.exercise_id,
          exercise: exercises.get(se.exercise_id),
          sets: (setsBySe.get(se.id) ?? []).sort((a, b) => a.set_number - b.set_number),
        })),
    })
    const mine = withItems(session)
    const { prs } = await loadPrData([...new Set(mine.items.map((it) => it.exercise_id))])
    const routine = session.routine_id ? await db.routine.get(session.routine_id) : undefined
    return { session, routine, summary: buildFinishSummary(mine, sessions.map(withItems), prs) }
  }, [id])
}
