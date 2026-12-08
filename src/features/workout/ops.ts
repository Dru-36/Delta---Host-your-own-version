import { db } from '../../db/db'
import { repo } from '../../db/repo'
import type {
  Exercise,
  PlannedSet,
  ProgressionRule,
  Routine,
  RoutineExercise,
  SessionExercise,
  SetType,
  TrackingType,
  WorkoutSession,
} from '../../db/types'
import { LIMITS } from '../../domain/config'
import { differsFromRoutine, type ExerciseShape } from '../../domain/workout/routineDiff'
import { hasValues, valuesOf, type SetValues } from '../../domain/workout/sets'

// Every workout write lives here so screens stay declarative and each action is one transaction.

const live = <T extends { deleted_at: string | null }>(r: T | undefined): r is T => !!r && r.deleted_at === null
const bySort = <T extends { sort_order: number }>(a: T, b: T) => a.sort_order - b.sort_order
const now = () => new Date().toISOString()

const emptyValues = { weight_kg: null, reps: null, duration_seconds: null, distance_km: null }

export class LimitError extends Error {}

// ---------- reads used by writes ----------

async function sessionExercises(sessionId: string) {
  return (await db.session_exercise.where('session_id').equals(sessionId).toArray()).filter(live).sort(bySort)
}

async function setsOf(sessionExerciseId: string) {
  return (await db.session_set.where('session_exercise_id').equals(sessionExerciseId).toArray())
    .filter(live)
    .sort((a, b) => a.set_number - b.set_number)
}

async function routineExercises(routineId: string) {
  return (await db.routine_exercise.where('routine_id').equals(routineId).toArray()).filter(live).sort(bySort)
}

export async function activeSession(): Promise<WorkoutSession | undefined> {
  return db.workout_session.filter((s) => s.finished_at === null && s.deleted_at === null).first()
}

/** Completed sets from the most recent finished session that had this exercise. */
export async function lastPerformance(exerciseId: string, excludeSessionId?: string) {
  const candidates = (await db.session_exercise.where('exercise_id').equals(exerciseId).toArray()).filter(
    (se) => live(se) && se.session_id !== excludeSessionId,
  )
  const sessions = await db.workout_session.bulkGet(candidates.map((c) => c.session_id))
  let best: { se: SessionExercise; started: string } | null = null
  candidates.forEach((se, i) => {
    const s = sessions[i]
    if (!live(s) || s.finished_at === null) return
    if (!best || s.started_at > best.started || (s.started_at === best.started && se.sort_order < best.se.sort_order))
      best = { se, started: s.started_at }
  })
  if (!best) return null
  const { se } = best as { se: SessionExercise }
  const sets = (await setsOf(se.id)).filter((s) => s.completed_at !== null)
  return { sessionExercise: se, sets }
}

/** Completed sets from the last `count` finished sessions that had this exercise, oldest first. */
export async function recentPerformances(exerciseId: string, count: number, excludeSessionId?: string) {
  const candidates = (await db.session_exercise.where('exercise_id').equals(exerciseId).toArray()).filter(
    (se) => live(se) && se.session_id !== excludeSessionId,
  )
  const sessions = await db.workout_session.bulkGet(candidates.map((c) => c.session_id))
  const finished = candidates
    .map((se, i) => ({ se, s: sessions[i] }))
    .filter((x): x is { se: SessionExercise; s: WorkoutSession } => live(x.s) && x.s.finished_at !== null)
    .sort((a, b) => a.s.started_at.localeCompare(b.s.started_at) || b.se.sort_order - a.se.sort_order)
  const out = []
  for (const { se } of finished.slice(-count)) {
    const sets = (await setsOf(se.id)).filter((s) => s.completed_at !== null)
    if (sets.length) out.push(sets)
  }
  return out
}

// ---------- sessions ----------

async function addSessionExercise(sessionId: string, exerciseId: string, sortOrder: number, planned?: PlannedSet[]) {
  const se = await repo.insert('session_exercise', {
    session_id: sessionId,
    exercise_id: exerciseId,
    sort_order: sortOrder,
    superset_group: null,
    note: null,
  })
  // From a routine: its planned sets. Added mid-session: the same set types as last time, or one set.
  let types: SetType[]
  if (planned?.length) types = planned.map((p) => p.set_type)
  else {
    const last = await lastPerformance(exerciseId, sessionId)
    types = last?.sets.length ? last.sets.map((s) => s.set_type) : ['normal']
  }
  for (const [i, set_type] of types.entries()) {
    await repo.insert('session_set', {
      session_exercise_id: se.id,
      set_number: i + 1,
      set_type,
      ...emptyValues,
      completed_at: null,
    })
  }
  return se
}

/** Starts a session, or returns the one already in progress. */
export async function startSession(routineId: string | null): Promise<WorkoutSession> {
  return repo.transact(async () => {
    const existing = await activeSession()
    if (existing) return existing
    const session = await repo.insert('workout_session', {
      routine_id: routineId,
      started_at: now(),
      finished_at: null,
      note: null,
    })
    if (routineId) {
      for (const [i, re] of (await routineExercises(routineId)).entries()) {
        const se = await addSessionExercise(session.id, re.exercise_id, i, re.planned_sets)
        if (re.superset_group !== null) await repo.update('session_exercise', se.id, { superset_group: re.superset_group })
      }
    }
    return session
  })
}

export async function addExercisesToSession(sessionId: string, exerciseIds: string[]) {
  return repo.transact(async () => {
    const existing = await sessionExercises(sessionId)
    let order = existing.length ? existing[existing.length - 1]!.sort_order + 1 : 0
    for (const id of exerciseIds) await addSessionExercise(sessionId, id, order++)
  })
}

export async function removeSessionExercise(sessionExerciseId: string, at = now()) {
  return repo.transact(async () => {
    for (const s of await setsOf(sessionExerciseId)) await repo.softDelete('session_set', s.id, at)
    await repo.softDelete('session_exercise', sessionExerciseId, at)
  })
}

/** Brings back a removed exercise and exactly the sets removed with it. */
export async function restoreSessionExercise(sessionExerciseId: string) {
  return repo.transact(async () => {
    const se = await db.session_exercise.get(sessionExerciseId)
    if (!se?.deleted_at) return
    for (const s of await db.session_set.where('session_exercise_id').equals(sessionExerciseId).toArray())
      if (s.deleted_at === se.deleted_at) await repo.restore('session_set', s.id)
    await repo.restore('session_exercise', sessionExerciseId)
  })
}

/** Moves an exercise one place up (-1) or down (+1). */
export async function moveSessionExercise(sessionId: string, sessionExerciseId: string, dir: -1 | 1) {
  return repo.transact(async () => {
    const list = await sessionExercises(sessionId)
    const i = list.findIndex((x) => x.id === sessionExerciseId)
    const j = i + dir
    if (i < 0 || j < 0 || j >= list.length) return
    const reordered = [...list]
    ;[reordered[i], reordered[j]] = [reordered[j]!, reordered[i]!]
    for (const [k, x] of reordered.entries()) {
      if (x.sort_order !== k) await repo.update('session_exercise', x.id, { sort_order: k })
    }
  })
}

/** Replaces the exercise; logged values belonged to the old one, so they're cleared. */
export async function swapSessionExercise(sessionExerciseId: string, exerciseId: string) {
  return repo.transact(async () => {
    await repo.update('session_exercise', sessionExerciseId, { exercise_id: exerciseId, note: null })
    for (const s of await setsOf(sessionExerciseId)) {
      await repo.update('session_set', s.id, { ...emptyValues, completed_at: null })
    }
  })
}

/** Adds a set that copies the values of the set above (not its done state). */
export async function addSet(sessionExerciseId: string) {
  return repo.transact(async () => {
    const sets = await setsOf(sessionExerciseId)
    const above = sets[sets.length - 1]
    await repo.insert('session_set', {
      session_exercise_id: sessionExerciseId,
      set_number: sets.length + 1,
      set_type: above?.set_type === 'warmup' ? 'normal' : (above?.set_type ?? 'normal'),
      ...(above ? valuesOf(above) : emptyValues),
      completed_at: null,
    })
  })
}

/**
 * Puts warm-up sets, ready to tick, ahead of the working sets. Unticked warm-ups already there
 * are replaced; ticked ones stay, so this never undoes logged work.
 */
export async function addWarmupSets(sessionExerciseId: string, warmups: { weight_kg: number; reps: number }[]) {
  return repo.transact(async () => {
    const sets = await setsOf(sessionExerciseId)
    for (const s of sets) if (s.set_type === 'warmup' && !s.completed_at) await repo.softDelete('session_set', s.id)
    // Ticked warm-ups first, then the new ones, then the working sets.
    const doneWarmups = sets.filter((s) => s.set_type === 'warmup' && s.completed_at)
    const working = sets.filter((s) => s.set_type !== 'warmup')
    for (const [i, w] of warmups.entries()) {
      await repo.insert('session_set', {
        session_exercise_id: sessionExerciseId,
        set_number: doneWarmups.length + i + 1,
        set_type: 'warmup',
        ...emptyValues,
        weight_kg: w.weight_kg,
        reps: w.reps,
        completed_at: null,
      })
    }
    const renumber = [...doneWarmups.map((s, i) => [s, i + 1] as const), ...working.map((s, i) => [s, doneWarmups.length + warmups.length + i + 1] as const)]
    for (const [s, n] of renumber) if (s.set_number !== n) await repo.update('session_set', s.id, { set_number: n })
  })
}

/** Sets the weight on every working set not yet ticked, e.g. to take a deload. */
export async function setWorkingWeight(sessionExerciseId: string, weightKg: number) {
  return repo.transact(async () => {
    for (const s of await setsOf(sessionExerciseId))
      if (s.set_type !== 'warmup' && !s.completed_at) await repo.update('session_set', s.id, { weight_kg: weightKg })
  })
}

export async function deleteSet(setId: string) {
  return repo.transact(async () => {
    const set = await db.session_set.get(setId)
    if (!set) return
    await repo.softDelete('session_set', setId)
    for (const [i, s] of (await setsOf(set.session_exercise_id)).entries()) {
      if (s.set_number !== i + 1) await repo.update('session_set', s.id, { set_number: i + 1 })
    }
  })
}

/** Puts a deleted set back at its old number, moving the sets after it down one. */
export async function restoreSet(setId: string) {
  return repo.transact(async () => {
    const set = await db.session_set.get(setId)
    if (!set?.deleted_at) return
    for (const s of await setsOf(set.session_exercise_id))
      if (s.set_number >= set.set_number) await repo.update('session_set', s.id, { set_number: s.set_number + 1 })
    await repo.restore('session_set', setId)
  })
}

export async function updateSet(setId: string, changes: Partial<SetValues> & { completed_at?: string | null }) {
  return repo.update('session_set', setId, changes)
}

/**
 * The tick button. Done → not done. Not done with values → done.
 * Empty → filled with `fill` (last time's values) and done, which is the one-tap path.
 * Returns false when there was nothing to fill with, so the caller can open the keypad.
 */
export async function toggleSet(
  setId: string,
  tracking: TrackingType,
  fill: Partial<SetValues> | null,
  completedAt: string = now(),
) {
  // Re-read inside the transaction: the screen's copy can lag a value typed a moment ago.
  return repo.transact(async () => {
    const set = await db.session_set.get(setId)
    if (!set) return true
    if (set.completed_at) {
      await repo.update('session_set', set.id, { completed_at: null })
      return true
    }
    const merged: SetValues = { ...set }
    if (fill) {
      for (const k of ['weight_kg', 'reps', 'duration_seconds', 'distance_km'] as const) {
        if (merged[k] === null && fill[k] !== undefined) merged[k] = fill[k]!
      }
    }
    if (!hasValues(merged, tracking)) return false
    await repo.update('session_set', set.id, { ...valuesOf(merged), completed_at: completedAt })
    return true
  })
}

export async function setSessionExerciseNote(sessionExerciseId: string, note: string) {
  return repo.update('session_exercise', sessionExerciseId, { note: note.trim() || null })
}

export async function setSessionNote(sessionId: string, note: string) {
  return repo.update('workout_session', sessionId, { note: note.trim() || null })
}

/** Soft-deletes the session with everything in it. Recoverable for 30 days. */
export async function deleteSession(sessionId: string) {
  const at = now()
  return repo.transact(async () => {
    for (const se of await sessionExercises(sessionId)) await removeSessionExercise(se.id, at)
    await repo.softDelete('workout_session', sessionId, at)
  })
}

/** Brings back a deleted session and exactly the rows deleted with it. */
export async function restoreSession(sessionId: string) {
  return repo.transact(async () => {
    const session = await db.workout_session.get(sessionId)
    if (!session?.deleted_at) return
    const at = session.deleted_at
    const ses = (await db.session_exercise.where('session_id').equals(sessionId).toArray()).filter((x) => x.deleted_at === at)
    for (const se of ses) {
      for (const s of await db.session_set.where('session_exercise_id').equals(se.id).toArray())
        if (s.deleted_at === at) await repo.restore('session_set', s.id)
      await repo.restore('session_exercise', se.id)
    }
    await repo.restore('workout_session', sessionId)
  })
}

/** Drops unticked sets and empty exercises; shared by finishing and saving an edit. */
async function pruneSession(sessionId: string) {
  for (const se of await sessionExercises(sessionId)) {
    const sets = await setsOf(se.id)
    const done = sets.filter((s) => s.completed_at !== null)
    for (const s of sets) if (!s.completed_at) await repo.softDelete('session_set', s.id)
    if (done.length === 0) await repo.softDelete('session_exercise', se.id)
    else
      for (const [i, s] of done.entries()) {
        if (s.set_number !== i + 1) await repo.update('session_set', s.id, { set_number: i + 1 })
      }
  }
}

/** Finishes editing a past workout: same clean-up as finishing, times unchanged. */
export async function saveEditedSession(sessionId: string) {
  return repo.transact(() => pruneSession(sessionId))
}

/** Moves a past workout in time, keeping set completion times inside it and in order. */
export async function setSessionTimes(sessionId: string, startedAt: string, durationMinutes: number) {
  return repo.transact(async () => {
    const session = await db.workout_session.get(sessionId)
    if (!session) return
    const shift = Date.parse(startedAt) - Date.parse(session.started_at)
    const finishedAt = new Date(Date.parse(startedAt) + Math.max(1, durationMinutes) * 60_000).toISOString()
    await repo.update('workout_session', sessionId, { started_at: startedAt, finished_at: finishedAt })
    if (shift === 0) return
    for (const se of await sessionExercises(sessionId))
      for (const set of await setsOf(se.id))
        if (set.completed_at)
          await repo.update('session_set', set.id, { completed_at: new Date(Date.parse(set.completed_at) + shift).toISOString() })
  })
}

async function shapeOfSession(sessionId: string): Promise<ExerciseShape[]> {
  const out: ExerciseShape[] = []
  for (const se of await sessionExercises(sessionId)) {
    out.push({
      exercise_id: se.exercise_id,
      superset_group: se.superset_group,
      set_types: (await setsOf(se.id)).map((s) => s.set_type),
    })
  }
  return out
}

/**
 * Drops unticked sets and empty exercises, then marks the session finished.
 * Returns whether the result differs from its routine, so the screen can ask once.
 */
export async function finishSession(sessionId: string): Promise<{ differs: boolean }> {
  return repo.transact(async () => {
    await pruneSession(sessionId)
    const session = await repo.update('workout_session', sessionId, { finished_at: now() })
    if (!session.routine_id) return { differs: false }
    const routine = (await routineExercises(session.routine_id)).map((re) => ({
      exercise_id: re.exercise_id,
      superset_group: re.superset_group,
      set_types: re.planned_sets.map((p) => p.set_type),
    }))
    return { differs: differsFromRoutine(await shapeOfSession(sessionId), routine) }
  })
}

/**
 * Rewrites the routine to match the finished session's structure. Planned targets are kept
 * for sets that still line up; new sets take the reps and kg actually done.
 */
export async function updateRoutineFromSession(sessionId: string) {
  return repo.transact(async () => {
    const session = await db.workout_session.get(sessionId)
    if (!session?.routine_id) return
    const old = await routineExercises(session.routine_id)
    const oldByExercise = new Map(old.map((re) => [re.exercise_id, re]))
    for (const re of old) await repo.softDelete('routine_exercise', re.id)
    for (const [i, se] of (await sessionExercises(sessionId)).entries()) {
      const prevPlan = oldByExercise.get(se.exercise_id)?.planned_sets ?? []
      const planned_sets: PlannedSet[] = (await setsOf(se.id)).map((s, j) => {
        const p = prevPlan[j]
        return p && p.set_type === s.set_type
          ? p
          : { set_type: s.set_type, target_reps_min: s.reps, target_reps_max: s.reps, target_kg: s.weight_kg }
      })
      await repo.insert('routine_exercise', {
        routine_id: session.routine_id,
        exercise_id: se.exercise_id,
        sort_order: i,
        superset_group: se.superset_group,
        planned_sets,
        ...keepRule(oldByExercise.get(se.exercise_id)),
      })
    }
  })
}

// ---------- supersets ----------

type GroupTable = 'session_exercise' | 'routine_exercise'
type Grouped = { id: string; superset_group: number | null }

async function siblings(table: GroupTable, id: string): Promise<Grouped[]> {
  if (table === 'session_exercise') {
    const se = await db.session_exercise.get(id)
    return se ? sessionExercises(se.session_id) : []
  }
  const re = await db.routine_exercise.get(id)
  return re ? routineExercises(re.routine_id) : []
}

/** Joins an exercise and the one after it into a superset (extending an existing one). */
export async function supersetWithNext(table: GroupTable, id: string) {
  return repo.transact(async () => {
    const list = await siblings(table, id)
    const i = list.findIndex((x) => x.id === id)
    const cur = list[i]
    const next = list[i + 1]
    if (!cur || !next) return
    const group =
      cur.superset_group ?? next.superset_group ?? list.reduce((m, x) => Math.max(m, x.superset_group ?? 0), 0) + 1
    if (cur.superset_group !== group) await repo.update(table, cur.id, { superset_group: group })
    if (next.superset_group !== group) await repo.update(table, next.id, { superset_group: group })
  })
}

/** Takes an exercise out of its superset; a superset left with one exercise dissolves. */
export async function removeFromSuperset(table: GroupTable, id: string) {
  return repo.transact(async () => {
    const list = await siblings(table, id)
    const cur = list.find((x) => x.id === id)
    if (!cur || cur.superset_group === null) return
    const group = cur.superset_group
    await repo.update(table, id, { superset_group: null })
    const left = list.filter((x) => x.id !== id && x.superset_group === group)
    if (left.length === 1) await repo.update(table, left[0]!.id, { superset_group: null })
  })
}

// ---------- routines ----------

async function activeRoutineCount() {
  return (await db.routine.toArray()).filter((r) => live(r) && !r.archived).length
}

async function assertRoutineRoom() {
  if ((await activeRoutineCount()) >= LIMITS.maxActiveRoutines)
    throw new LimitError(`You can have up to ${LIMITS.maxActiveRoutines} routines. Archive one to add another.`)
}

const defaultPlan = (): PlannedSet[] =>
  Array.from({ length: 3 }, () => ({ set_type: 'normal', target_reps_min: null, target_reps_max: null, target_kg: null }))

export async function createRoutine(name: string): Promise<Routine> {
  return repo.transact(async () => {
    await assertRoutineRoom()
    const all = (await db.routine.toArray()).filter(live)
    return repo.insert('routine', {
      name: name.trim() || 'New routine',
      weekdays: [],
      sort_order: all.reduce((m, r) => Math.max(m, r.sort_order + 1), 0),
      archived: false,
    })
  })
}

export async function updateRoutine(id: string, changes: Partial<Pick<Routine, 'name' | 'weekdays'>>) {
  return repo.update('routine', id, changes)
}

export async function duplicateRoutine(id: string): Promise<Routine> {
  return repo.transact(async () => {
    const source = await db.routine.get(id)
    if (!source) throw new Error('Routine not found')
    const copy = await createRoutine(`${source.name} (copy)`)
    for (const re of await routineExercises(id)) {
      await repo.insert('routine_exercise', {
        routine_id: copy.id,
        exercise_id: re.exercise_id,
        sort_order: re.sort_order,
        superset_group: re.superset_group,
        planned_sets: structuredClone(re.planned_sets),
        ...keepRule(re),
      })
    }
    return copy
  })
}

export async function setRoutineArchived(id: string, archived: boolean) {
  return repo.transact(async () => {
    if (!archived) await assertRoutineRoom()
    await repo.update('routine', id, { archived })
  })
}

export async function deleteRoutine(id: string) {
  const at = now()
  return repo.transact(async () => {
    for (const re of await routineExercises(id)) await repo.softDelete('routine_exercise', re.id, at)
    await repo.softDelete('routine', id, at)
  })
}

/**
 * Brings back a deleted routine and the exercises deleted with it. If 10 routines are
 * already active it comes back archived rather than failing.
 */
export async function restoreRoutine(id: string): Promise<{ archived: boolean }> {
  return repo.transact(async () => {
    const routine = await db.routine.get(id)
    if (!routine?.deleted_at) return { archived: routine?.archived ?? false }
    const at = routine.deleted_at
    for (const re of await db.routine_exercise.where('routine_id').equals(id).toArray())
      if (re.deleted_at === at) await repo.restore('routine_exercise', re.id)
    const full = !routine.archived && (await activeRoutineCount()) >= LIMITS.maxActiveRoutines
    await repo.restore('routine', id)
    if (full) await repo.update('routine', id, { archived: true })
    return { archived: routine.archived || full }
  })
}

export async function moveRoutine(id: string, dir: -1 | 1) {
  return repo.transact(async () => {
    const list = (await db.routine.toArray()).filter((r) => live(r) && !r.archived).sort(bySort)
    const i = list.findIndex((r) => r.id === id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j]!, list[i]!]
    for (const [k, r] of list.entries()) if (r.sort_order !== k) await repo.update('routine', r.id, { sort_order: k })
  })
}

export async function addRoutineExercises(routineId: string, exerciseIds: string[]) {
  return repo.transact(async () => {
    const list = await routineExercises(routineId)
    let order = list.length ? list[list.length - 1]!.sort_order + 1 : 0
    for (const exercise_id of exerciseIds) {
      await repo.insert('routine_exercise', {
        routine_id: routineId,
        exercise_id,
        sort_order: order++,
        superset_group: null,
        planned_sets: defaultPlan(),
      })
    }
  })
}

/** A chosen progression rule, only when there is one, so rows without it never send the column. */
const keepRule = (re: RoutineExercise | undefined) => (re?.progression ? { progression: re.progression } : {})

export async function setProgressionRule(routineExerciseId: string, progression: ProgressionRule) {
  return repo.update('routine_exercise', routineExerciseId, { progression })
}

export async function updatePlannedSets(routineExerciseId: string, planned_sets: PlannedSet[]) {
  return repo.update('routine_exercise', routineExerciseId, { planned_sets })
}

export async function removeRoutineExercise(routineExerciseId: string) {
  return repo.softDelete('routine_exercise', routineExerciseId)
}

export async function restoreRoutineExercise(routineExerciseId: string) {
  return repo.restore('routine_exercise', routineExerciseId)
}

export async function moveRoutineExercise(routineId: string, routineExerciseId: string, dir: -1 | 1) {
  return repo.transact(async () => {
    const list = await routineExercises(routineId)
    const i = list.findIndex((x) => x.id === routineExerciseId)
    const j = i + dir
    if (i < 0 || j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j]!, list[i]!]
    for (const [k, x] of list.entries()) if (x.sort_order !== k) await repo.update('routine_exercise', x.id, { sort_order: k })
  })
}

export async function swapRoutineExercise(routineExerciseId: string, exerciseId: string) {
  return repo.update('routine_exercise', routineExerciseId, { exercise_id: exerciseId })
}

// ---------- exercises ----------

export type ExerciseFields = Pick<Exercise, 'name' | 'tracking_type' | 'primary_muscle' | 'secondary_muscles' | 'equipment'>

export async function createExercise(fields: ExerciseFields): Promise<Exercise> {
  return repo.insert('exercise', { ...fields, name: fields.name.trim(), is_custom: true, archived: false })
}

export async function updateExercise(id: string, fields: Partial<ExerciseFields>) {
  return repo.update('exercise', id, fields)
}

export async function setExerciseArchived(id: string, archived: boolean) {
  return repo.update('exercise', id, { archived })
}

export type { RoutineExercise }
