import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../../db/db'
import { setCurrentUserId } from '../../db/repo'
import { seedExercises, seedId } from '../../db/seed'
import { loadPrData } from './prData'
import {
  addExercisesToSession,
  addRoutineExercises,
  addSet,
  addWarmupSets,
  createExercise,
  createRoutine,
  deleteRoutine,
  deleteSession,
  deleteSet,
  duplicateRoutine,
  finishSession,
  lastPerformance,
  LimitError,
  recentPerformances,
  removeFromSuperset,
  removeSessionExercise,
  restoreSessionExercise,
  restoreSet,
  saveEditedSession,
  setSessionTimes,
  setWorkingWeight,
  supersetWithNext,
  restoreRoutine,
  restoreSession,
  setRoutineArchived,
  startSession,
  toggleSet,
  updateRoutineFromSession,
  updateSet,
} from './ops'

const live = <T extends { deleted_at: string | null }>(rows: T[]) => rows.filter((r) => r.deleted_at === null)

async function setsFor(sessionId: string) {
  const ses = live(await db.session_exercise.where('session_id').equals(sessionId).toArray()).sort(
    (a, b) => a.sort_order - b.sort_order,
  )
  const out = []
  for (const se of ses) {
    const sets = live(await db.session_set.where('session_exercise_id').equals(se.id).toArray()).sort(
      (a, b) => a.set_number - b.set_number,
    )
    out.push({ se, sets })
  }
  return out
}

let bench: string
let row: string

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  setCurrentUserId('user-1')
  bench = (await createExercise({ name: 'Bench', tracking_type: 'weight_reps', primary_muscle: 'chest', secondary_muscles: [], equipment: 'barbell' })).id
  row = (await createExercise({ name: 'Row', tracking_type: 'weight_reps', primary_muscle: 'middle back', secondary_muscles: [], equipment: 'barbell' })).id
})

async function logSession(routineId: string | null, values: [number, number][]) {
  const s = await startSession(routineId)
  if (!routineId) await addExercisesToSession(s.id, [bench])
  const { sets } = (await setsFor(s.id))[0]!
  for (let i = sets.length; i < values.length; i++) await addSet(sets[0]!.session_exercise_id)
  const all = (await setsFor(s.id))[0]!.sets
  for (const [i, [kg, reps]] of values.entries()) {
    await updateSet(all[i]!.id, { weight_kg: kg, reps, completed_at: new Date().toISOString() })
  }
  await finishSession(s.id)
  return s
}

describe('sessions', () => {
  it('copies the routine into the session, leaving values empty', async () => {
    const r = await createRoutine('Push')
    await addRoutineExercises(r.id, [bench, row])
    const s = await startSession(r.id)
    const shape = await setsFor(s.id)
    expect(shape.map((x) => x.se.exercise_id)).toEqual([bench, row])
    expect(shape[0]!.sets).toHaveLength(3)
    expect(shape[0]!.sets.every((x) => x.weight_kg === null && x.completed_at === null)).toBe(true)
  })

  it('only ever has one session in progress', async () => {
    const a = await startSession(null)
    const b = await startSession(null)
    expect(b.id).toBe(a.id)
  })

  it('ticking an empty set fills last time’s values in one call', async () => {
    await logSession(null, [[80, 8], [80, 7]])
    const s = await startSession(null)
    await addExercisesToSession(s.id, [bench])
    const { sets } = (await setsFor(s.id))[0]!
    expect(sets).toHaveLength(2) // same number of sets as last time
    const last = await lastPerformance(bench, s.id)
    expect(await toggleSet(sets[1]!.id, 'weight_reps', last!.sets[1]!)).toBe(true)
    const ticked = await db.session_set.get(sets[1]!.id)
    expect(ticked).toMatchObject({ weight_kg: 80, reps: 7 })
    expect(ticked!.completed_at).not.toBeNull()
  })

  it('reports nothing to fill for a first-ever empty set', async () => {
    const s = await startSession(null)
    await addExercisesToSession(s.id, [bench])
    const { sets } = (await setsFor(s.id))[0]!
    expect(await toggleSet(sets[0]!.id, 'weight_reps', null)).toBe(false)
  })

  it('ticking uses values saved a moment ago, not a stale copy', async () => {
    const s = await startSession(null)
    await addExercisesToSession(s.id, [bench])
    const stale = (await setsFor(s.id))[0]!.sets[0]!
    await updateSet(stale.id, { weight_kg: 62.5, reps: 8 })
    expect(await toggleSet(stale.id, 'weight_reps', null)).toBe(true)
    expect((await db.session_set.get(stale.id))!.completed_at).not.toBeNull()
  })

  it('new sets copy the set above', async () => {
    const s = await startSession(null)
    await addExercisesToSession(s.id, [bench])
    const first = (await setsFor(s.id))[0]!.sets[0]!
    await updateSet(first.id, { weight_kg: 60, reps: 10 })
    await addSet(first.session_exercise_id)
    const second = (await setsFor(s.id))[0]!.sets[1]!
    expect(second).toMatchObject({ set_number: 2, weight_kg: 60, reps: 10, completed_at: null })
  })

  it('renumbers sets after a delete', async () => {
    const s = await startSession(null)
    await addExercisesToSession(s.id, [bench])
    const seId = (await setsFor(s.id))[0]!.se.id
    await addSet(seId)
    await addSet(seId)
    await deleteSet((await setsFor(s.id))[0]!.sets[0]!.id)
    expect((await setsFor(s.id))[0]!.sets.map((x) => x.set_number)).toEqual([1, 2])
  })

  it('finishing drops unticked sets and empty exercises', async () => {
    const r = await createRoutine('Push')
    await addRoutineExercises(r.id, [bench, row])
    const s = await startSession(r.id)
    const [b] = await setsFor(s.id)
    await updateSet(b!.sets[0]!.id, { weight_kg: 100, reps: 5, completed_at: new Date().toISOString() })
    const { differs } = await finishSession(s.id)
    const after = await setsFor(s.id)
    expect(after).toHaveLength(1)
    expect(after[0]!.sets).toHaveLength(1)
    expect(differs).toBe(true)
  })

  it('a session done exactly as planned does not differ from its routine', async () => {
    const r = await createRoutine('Push')
    await addRoutineExercises(r.id, [bench])
    const s = await startSession(r.id)
    for (const set of (await setsFor(s.id))[0]!.sets)
      await updateSet(set.id, { weight_kg: 50, reps: 10, completed_at: new Date().toISOString() })
    expect((await finishSession(s.id)).differs).toBe(false)
  })

  it('can write session changes back to the routine', async () => {
    const r = await createRoutine('Push')
    await addRoutineExercises(r.id, [bench])
    const s = await startSession(r.id)
    await addExercisesToSession(s.id, [row])
    for (const { sets } of await setsFor(s.id))
      for (const set of sets) await updateSet(set.id, { weight_kg: 40, reps: 12, completed_at: new Date().toISOString() })
    await finishSession(s.id)
    await updateRoutineFromSession(s.id)
    const plan = live(await db.routine_exercise.where('routine_id').equals(r.id).toArray()).sort((a, b) => a.sort_order - b.sort_order)
    expect(plan.map((p) => p.exercise_id)).toEqual([bench, row])
    expect(plan[0]!.planned_sets[0]!.target_reps_min).toBeNull() // kept the original target
    expect(plan[1]!.planned_sets[0]).toMatchObject({ target_reps_min: 12, target_kg: 40 })
  })

  it('previous values come from the latest finished session, whatever the routine', async () => {
    await logSession(null, [[60, 10]])
    await logSession(null, [[70, 8]])
    const s = await startSession(null)
    expect((await lastPerformance(bench, s.id))!.sets[0]).toMatchObject({ weight_kg: 70, reps: 8 })
  })
})

describe('routines', () => {
  it('stops at 10 active routines, counting duplicates and unarchiving', async () => {
    const rs = []
    for (let i = 0; i < 10; i++) rs.push(await createRoutine(`R${i}`))
    await expect(createRoutine('R11')).rejects.toBeInstanceOf(LimitError)
    await expect(duplicateRoutine(rs[0]!.id)).rejects.toBeInstanceOf(LimitError)
    await setRoutineArchived(rs[0]!.id, true)
    await createRoutine('R11')
    await expect(setRoutineArchived(rs[0]!.id, false)).rejects.toBeInstanceOf(LimitError)
  })

  it('duplicates exercises and planned sets', async () => {
    const r = await createRoutine('Legs')
    await addRoutineExercises(r.id, [bench, row])
    const copy = await duplicateRoutine(r.id)
    const plan = live(await db.routine_exercise.where('routine_id').equals(copy.id).toArray())
    expect(copy.name).toBe('Legs (copy)')
    expect(plan).toHaveLength(2)
  })
})

describe('restore', () => {
  it('restores a workout with exactly the sets it had, not ones dropped at finish', async () => {
    const r = await createRoutine('Push')
    await addRoutineExercises(r.id, [bench])
    const s = await startSession(r.id)
    const first = (await setsFor(s.id))[0]!.sets[0]!
    await updateSet(first.id, { weight_kg: 100, reps: 5, completed_at: new Date().toISOString() })
    await finishSession(s.id) // drops 2 unticked sets
    await new Promise((res) => setTimeout(res, 5))
    await deleteSession(s.id)
    expect(await setsFor(s.id)).toHaveLength(0)
    await restoreSession(s.id)
    const back = await setsFor(s.id)
    expect(back).toHaveLength(1)
    expect(back[0]!.sets.map((x) => x.weight_kg)).toEqual([100])
  })

  it('restores a routine with its exercises, archived if 10 are already active', async () => {
    const r = await createRoutine('Legs')
    await addRoutineExercises(r.id, [bench, row])
    await deleteRoutine(r.id)
    for (let i = 0; i < 10; i++) await createRoutine(`R${i}`)
    expect(await restoreRoutine(r.id)).toEqual({ archived: true })
    expect(live(await db.routine_exercise.where('routine_id').equals(r.id).toArray())).toHaveLength(2)
  })

  it('puts a deleted set back at its old number', async () => {
    const s = await startSession(null)
    await addExercisesToSession(s.id, [bench])
    const seId = (await setsFor(s.id))[0]!.se.id
    await addSet(seId)
    await addSet(seId)
    const sets = (await setsFor(s.id))[0]!.sets
    for (const [i, x] of sets.entries()) await updateSet(x.id, { reps: i + 1 })
    await deleteSet(sets[1]!.id)
    await restoreSet(sets[1]!.id)
    expect((await setsFor(s.id))[0]!.sets.map((x) => [x.set_number, x.reps])).toEqual([[1, 1], [2, 2], [3, 3]])
  })

  it('restores a removed exercise with exactly the sets removed with it', async () => {
    const s = await startSession(null)
    await addExercisesToSession(s.id, [bench, row])
    const { se, sets } = (await setsFor(s.id))[0]!
    await addSet(se.id)
    await deleteSet(sets[0]!.id) // deleted earlier, so it stays deleted
    await new Promise((res) => setTimeout(res, 5))
    await removeSessionExercise(se.id)
    expect(await setsFor(s.id)).toHaveLength(1)
    await restoreSessionExercise(se.id)
    const back = await setsFor(s.id)
    expect(back.map((x) => x.se.exercise_id)).toEqual([bench, row])
    expect(back[0]!.sets).toHaveLength(1)
  })
})

describe('seedExercises', () => {
  it('adds ~500 exercises once, with stable ids, queued for upload', async () => {
    await seedExercises()
    const count = await db.exercise.count()
    expect(count).toBeGreaterThan(500)
    expect(await db.exercise.get(seedId('Barbell_Bench_Press_-_Medium_Grip'))).toMatchObject({
      name: 'Bench Press (Barbell)',
      is_custom: false,
    })
    await seedExercises()
    expect(await db.exercise.count()).toBe(count)
  })

  it('never overwrites a seed exercise already on the device', async () => {
    const id = seedId('Barbell_Bench_Press_-_Medium_Grip')
    await db.exercise.put({ ...(await createExercise({ name: 'x', tracking_type: 'weight_reps', primary_muscle: 'chest', secondary_muscles: [], equipment: null })), id, name: 'My bench' })
    await seedExercises()
    expect((await db.exercise.get(id))!.name).toBe('My bench')
  })
})

describe('supersets', () => {
  it('joins with the next exercise, extends, and dissolves when one is left', async () => {
    const third = (await createExercise({ name: 'Fly', tracking_type: 'weight_reps', primary_muscle: 'chest', secondary_muscles: [], equipment: 'cable' })).id
    const r = await createRoutine('Push')
    await addRoutineExercises(r.id, [bench, row, third])
    const list = async () =>
      live(await db.routine_exercise.where('routine_id').equals(r.id).toArray()).sort((a, b) => a.sort_order - b.sort_order)
    const [first, second] = await list()
    await supersetWithNext('routine_exercise', first!.id)
    await supersetWithNext('routine_exercise', second!.id)
    let [a, b, c] = await list()
    expect(a!.superset_group).not.toBeNull()
    expect(new Set([a!.superset_group, b!.superset_group, c!.superset_group]).size).toBe(1)
    await removeFromSuperset('routine_exercise', c!.id)
    await removeFromSuperset('routine_exercise', b!.id)
    ;[a, b, c] = await list()
    expect([a!.superset_group, b!.superset_group, c!.superset_group]).toEqual([null, null, null])
  })

  it('carries a routine superset into the workout', async () => {
    const r = await createRoutine('Push')
    await addRoutineExercises(r.id, [bench, row])
    const [a] = live(await db.routine_exercise.where('routine_id').equals(r.id).toArray()).sort((x, y) => x.sort_order - y.sort_order)
    await supersetWithNext('routine_exercise', a!.id)
    const s = await startSession(r.id)
    const groups = (await setsFor(s.id)).map((x) => x.se.superset_group)
    expect(groups[0]).not.toBeNull()
    expect(groups[0]).toBe(groups[1])
  })
})

describe('PRs from logged workouts', () => {
  it('flags a heavier working set, never a heavier warm-up, and counts per session', async () => {
    const first = await logSession(null, [[100, 5]])
    await new Promise((res) => setTimeout(res, 5))
    const s = await startSession(null)
    await addExercisesToSession(s.id, [bench])
    const [warm] = (await setsFor(s.id))[0]!.sets
    await updateSet(warm!.id, { set_type: 'warmup', weight_kg: 120, reps: 2, completed_at: new Date().toISOString() })
    await addSet(warm!.session_exercise_id)
    const work = (await setsFor(s.id))[0]!.sets[1]!
    await new Promise((res) => setTimeout(res, 5))
    await updateSet(work.id, { set_type: 'normal', weight_kg: 102.5, reps: 5, completed_at: new Date().toISOString() })
    await finishSession(s.id)

    const pr = await loadPrData()
    expect(pr.prs.has(warm!.id)).toBe(false)
    expect(pr.prs.get(work.id)).toEqual(expect.arrayContaining(['weight', 'e1rm', 'volume']))
    expect(pr.perSession.get(first.id)).toBeUndefined() // the first log is the baseline
    expect(pr.perSession.get(s.id)).toBe(3)
  })
})

describe('editing a past workout', () => {
  it('ticks new sets inside the workout and tidies on save', async () => {
    const s = await logSession(null, [[60, 10]])
    const finished = (await db.workout_session.get(s.id))!.finished_at!
    const seId = (await setsFor(s.id))[0]!.se.id
    await addSet(seId)
    await addSet(seId)
    const added = (await setsFor(s.id))[0]!.sets[1]!
    await toggleSet(added.id, 'weight_reps', null, finished)
    expect((await db.session_set.get(added.id))!.completed_at).toBe(finished)
    await saveEditedSession(s.id)
    expect((await setsFor(s.id))[0]!.sets).toHaveLength(2)
    expect((await db.workout_session.get(s.id))!.finished_at).toBe(finished)
  })

  it('moves the workout and its set times together', async () => {
    const s = await logSession(null, [[60, 10]])
    const before = (await setsFor(s.id))[0]!.sets[0]!.completed_at!
    const oldStart = (await db.workout_session.get(s.id))!.started_at
    const newStart = new Date(Date.parse(oldStart) - 86_400_000).toISOString()
    await setSessionTimes(s.id, newStart, 45)
    const moved = (await db.workout_session.get(s.id))!
    expect(moved.started_at).toBe(newStart)
    expect(Date.parse(moved.finished_at!) - Date.parse(newStart)).toBe(45 * 60_000)
    const after = (await setsFor(s.id))[0]!.sets[0]!.completed_at!
    expect(Date.parse(before) - Date.parse(after)).toBe(86_400_000)
  })
})

describe('coaching helpers', () => {
  it('puts warm-ups ahead of the working sets, replacing unticked ones and keeping ticked ones', async () => {
    const s = await startSession(null)
    await addExercisesToSession(s.id, [bench])
    const seId = (await setsFor(s.id))[0]!.se.id
    await addSet(seId)
    await addWarmupSets(seId, [{ weight_kg: 20, reps: 10 }, { weight_kg: 40, reps: 5 }])
    let sets = (await setsFor(s.id))[0]!.sets
    expect(sets.map((x) => [x.set_number, x.set_type, x.weight_kg])).toEqual([
      [1, 'warmup', 20],
      [2, 'warmup', 40],
      [3, 'normal', null],
      [4, 'normal', null],
    ])

    await toggleSet(sets[0]!.id, 'weight_reps', null)
    await addWarmupSets(seId, [{ weight_kg: 60, reps: 3 }])
    sets = (await setsFor(s.id))[0]!.sets
    expect(sets.map((x) => [x.set_number, x.set_type, x.weight_kg, !!x.completed_at])).toEqual([
      [1, 'warmup', 20, true],
      [2, 'warmup', 60, false],
      [3, 'normal', null, false],
      [4, 'normal', null, false],
    ])
  })

  it('sets a deload weight on unticked working sets only', async () => {
    const s = await startSession(null)
    await addExercisesToSession(s.id, [bench])
    const seId = (await setsFor(s.id))[0]!.se.id
    await addSet(seId)
    await addWarmupSets(seId, [{ weight_kg: 20, reps: 10 }])
    const [, first] = (await setsFor(s.id))[0]!.sets
    await updateSet(first!.id, { weight_kg: 80, reps: 8, completed_at: new Date().toISOString() })
    await setWorkingWeight(seId, 72.5)
    expect((await setsFor(s.id))[0]!.sets.map((x) => x.weight_kg)).toEqual([20, 80, 72.5])
  })

  it('returns the last finished sessions oldest first', async () => {
    await logSession(null, [[60, 8]])
    await logSession(null, [[62.5, 8]])
    await logSession(null, [[65, 8]])
    const recent = await recentPerformances(bench, 2)
    expect(recent.map((sets) => sets[0]!.weight_kg)).toEqual([62.5, 65])
  })
})
