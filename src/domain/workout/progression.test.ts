import { describe, expect, it } from 'vitest'
import type { PlannedSet, SetType } from '../../db/types'
import { nextSession, ruleFor } from './progression'
import type { SetValues } from './sets'

const set = (weight_kg: number | null, reps: number | null, rir?: number, set_type: SetType = 'normal'): SetValues => ({
  set_type,
  weight_kg,
  reps,
  duration_seconds: null,
  distance_km: null,
  rir,
})
const plan = (min: number | null, max: number | null, n: number): PlannedSet[] =>
  Array.from({ length: n }, () => ({ set_type: 'normal', target_reps_min: min, target_reps_max: max, target_kg: null }))
const current = (n: number) => Array.from({ length: n }, () => ({ set_type: 'normal' as SetType }))

describe('ruleFor', () => {
  it('defaults to double progression, and only weighted lifts can change it', () => {
    expect(ruleFor(null, 'weight_reps')).toBe('double')
    expect(ruleFor('linear', 'weight_reps')).toBe('linear')
    expect(ruleFor('linear', 'bodyweight')).toBe('double')
  })
})

describe('nextSession', () => {
  it('says nothing before there is any history', () => {
    expect(nextSession('double', current(2), [null, null], plan(6, 8, 2), 'weight_reps', 2.5)).toEqual({ targets: [null, null], reason: null })
  })

  it('explains double progression while reps climb and when weight goes up', () => {
    const climbing = nextSession('double', current(2), [set(80, 7), set(80, 6)], plan(6, 8, 2), 'weight_reps', 2.5)
    expect(climbing.targets).toEqual([{ weight_kg: 80, reps: 8 }, { weight_kg: 80, reps: 7 }])
    expect(climbing.reason).toBe('Add a rep each set until all reach 8, then add weight')

    const up = nextSession('double', current(2), [set(80, 8), set(80, 8)], plan(6, 8, 2), 'weight_reps', 2.5)
    expect(up.reason).toBe('All sets hit 8: +2.5 kg, back to 6 reps')

    const easy = nextSession('double', current(2), [set(80, 8, 3), set(80, 8, 4)], plan(6, 8, 2), 'weight_reps', 2.5)
    expect(easy.targets[0]).toEqual({ weight_kg: 85, reps: 6 })
    expect(easy.reason).toBe('All sets hit 8 with reps to spare: +5 kg, back to 6 reps')
  })

  it('linear: fixed reps, weight up only when every set hit them', () => {
    const hit = nextSession('linear', current(3), [set(100, 5), set(100, 5), set(100, 6)], plan(5, 5, 3), 'weight_reps', 2.5)
    expect(hit.targets).toEqual([{ weight_kg: 102.5, reps: 5 }, { weight_kg: 102.5, reps: 5 }, { weight_kg: 102.5, reps: 5 }])
    expect(hit.reason).toBe('All sets hit their reps: +2.5 kg')

    const missed = nextSession('linear', current(3), [set(100, 5), set(100, 4), set(100, 3)], plan(5, 5, 3), 'weight_reps', 2.5)
    expect(missed.targets).toEqual([{ weight_kg: 100, reps: 5 }, { weight_kg: 100, reps: 5 }, { weight_kg: 100, reps: 5 }])
    expect(missed.reason).toBe('Set 2 got 4 of 5: same weight again')

    const skipped = nextSession('linear', current(2), [set(100, 5), null], plan(5, 5, 2), 'weight_reps', 2.5)
    expect(skipped.targets).toEqual([{ weight_kg: 100, reps: 5 }, null])
    expect(skipped.reason).toBe('Set 2 wasn’t done last time: same weight again')
  })

  it('linear: without a planned rep count, last time’s reps are the goal; warm-ups repeat', () => {
    const cur = [{ set_type: 'warmup' as SetType }, { set_type: 'normal' as SetType }]
    const r = nextSession('linear', cur, [set(60, 5, undefined, 'warmup'), set(100, 5)], undefined, 'weight_reps', 2.5)
    expect(r.targets).toEqual([{ weight_kg: 60, reps: 5 }, { weight_kg: 102.5, reps: 5 }])
  })

  it('off: no targets, so the screen shows last time', () => {
    expect(nextSession('off', current(1), [set(80, 8)], plan(6, 8, 1), 'weight_reps', 2.5)).toEqual({
      targets: [null],
      reason: 'No progression: repeat last time',
    })
  })

  it('bodyweight adds reps; cardio has no targets', () => {
    expect(nextSession('double', current(1), [set(null, 10)], undefined, 'bodyweight', 2.5)).toEqual({
      targets: [{ weight_kg: null, reps: 11 }],
      reason: 'Add a rep each set',
    })
    expect(nextSession('double', current(1), [set(null, null)], undefined, 'cardio', 2.5).reason).toBeNull()
  })
})
