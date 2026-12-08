import { describe, expect, it } from 'vitest'
import type { PlannedSet, SetType } from '../../db/types'
import { compareSet, overloadTargets } from './overload'
import type { SetValues } from './sets'

const set = (
  weight_kg: number | null,
  reps: number | null,
  set_type: SetType = 'normal',
): SetValues => ({
  set_type,
  weight_kg,
  reps,
  duration_seconds: null,
  distance_km: null,
})
const plan = (min: number, max: number, n: number): PlannedSet[] =>
  Array.from({ length: n }, () => ({
    set_type: 'normal',
    target_reps_min: min,
    target_reps_max: max,
    target_kg: null,
  }))
const current = (n: number) => Array.from({ length: n }, () => ({ set_type: 'normal' as SetType }))

describe('overloadTargets', () => {
  it('adds a rep to each working set below the top of the range', () => {
    const prev = [set(80, 8), set(80, 7), set(80, 6)]
    expect(overloadTargets(current(3), prev, plan(6, 8, 3), 'weight_reps', 2.5)).toEqual([
      { weight_kg: 80, reps: 8 },
      { weight_kg: 80, reps: 8 },
      { weight_kg: 80, reps: 7 },
    ])
  })

  it('adds a weight step and restarts the range once every set hit the top', () => {
    const prev = [set(80, 8), set(80, 8), set(80, 9)]
    expect(overloadTargets(current(3), prev, plan(6, 8, 3), 'weight_reps', 2.5)).toEqual([
      { weight_kg: 82.5, reps: 6 },
      { weight_kg: 82.5, reps: 6 },
      { weight_kg: 82.5, reps: 6 },
    ])
  })

  it('uses the default 8–12 range without a routine', () => {
    expect(
      overloadTargets(current(2), [set(20, 12), set(20, 11)], undefined, 'weight_reps', 2),
    ).toEqual([
      { weight_kg: 20, reps: 12 },
      { weight_kg: 20, reps: 12 },
    ])
    expect(overloadTargets(current(1), [set(20, 12)], undefined, 'weight_reps', 2)).toEqual([
      { weight_kg: 22, reps: 8 },
    ])
  })

  it('does not bump the weight when a working set is new this time', () => {
    expect(
      overloadTargets(current(2), [set(80, 8), null], plan(6, 8, 2), 'weight_reps', 2.5),
    ).toEqual([{ weight_kg: 80, reps: 8 }, null])
  })

  it('repeats warm-ups and ignores them for the weight decision', () => {
    const cur = [{ set_type: 'warmup' as SetType }, { set_type: 'normal' as SetType }]
    expect(
      overloadTargets(cur, [set(40, 5, 'warmup'), set(80, 8)], plan(6, 8, 2), 'weight_reps', 2.5),
    ).toEqual([
      { weight_kg: 40, reps: 5 },
      { weight_kg: 82.5, reps: 6 },
    ])
  })

  it('adds two weight steps when every working set reached the top with reps to spare', () => {
    const rated = (rir: number | null) => ({ ...set(80, 8), rir })
    expect(overloadTargets(current(2), [rated(3), rated(4)], plan(6, 8, 2), 'weight_reps', 2.5)).toEqual([
      { weight_kg: 85, reps: 6 },
      { weight_kg: 85, reps: 6 },
    ])
    // A grinding set, or one left unrated, keeps the usual single step.
    expect(overloadTargets(current(2), [rated(3), rated(1)], plan(6, 8, 2), 'weight_reps', 2.5)[0]).toEqual({ weight_kg: 82.5, reps: 6 })
    expect(overloadTargets(current(2), [rated(3), rated(null)], plan(6, 8, 2), 'weight_reps', 2.5)[0]).toEqual({ weight_kg: 82.5, reps: 6 })
    // Easy sets below the top of the range still just add a rep.
    expect(overloadTargets(current(1), [{ ...set(80, 6), rir: 4 }], plan(6, 8, 1), 'weight_reps', 2.5)).toEqual([{ weight_kg: 80, reps: 7 }])
  })

  it('adds reps only for bodyweight, and nothing for cardio', () => {
    expect(overloadTargets(current(1), [set(10, 12)], undefined, 'bodyweight', 2.5)).toEqual([
      { weight_kg: 10, reps: 13 },
    ])
    expect(overloadTargets(current(1), [set(null, null)], undefined, 'cardio', 2.5)).toEqual([null])
  })
})

describe('compareSet', () => {
  it('counts heavier or more reps at the same weight as beating last time', () => {
    expect(compareSet(set(82.5, 6), set(80, 8), 'weight_reps')).toBe('beat')
    expect(compareSet(set(80, 9), set(80, 8), 'weight_reps')).toBe('beat')
    expect(compareSet(set(80, 8), set(80, 8), 'weight_reps')).toBe('matched')
    expect(compareSet(set(80, 7), set(80, 8), 'weight_reps')).toBe('below')
    expect(compareSet(set(77.5, 10), set(80, 8), 'weight_reps')).toBe('below')
  })

  it('has nothing to say without a previous set', () => {
    expect(compareSet(set(80, 8), null, 'weight_reps')).toBeNull()
  })
})
