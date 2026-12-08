import { describe, expect, it } from 'vitest'
import type { SetType } from '../../db/types'
import { matchPrevious } from './previousValues'
import { differsFromRoutine } from './routineDiff'
import { hasValues } from './sets'
import { setVolume, totalVolume, workingSetCount } from './volume'

const set = (set_type: SetType, weight_kg: number | null, reps: number | null) => ({
  set_type,
  weight_kg,
  reps,
  duration_seconds: null,
  distance_km: null,
})

describe('matchPrevious', () => {
  const last = [set('warmup', 40, 10), set('normal', 80, 8), set('normal', 80, 7), set('failure', 80, 6)]

  it('matches working sets to working sets by position, skipping warm-ups', () => {
    const current = [set('normal', null, null), set('normal', null, null)]
    expect(matchPrevious(last, current).map((p) => p?.reps)).toEqual([8, 7])
  })

  it('keeps matching correctly when today has more warm-ups than last time', () => {
    const current = [set('warmup', null, null), set('warmup', null, null), set('normal', null, null)]
    const result = matchPrevious(last, current)
    expect(result[0]?.weight_kg).toBe(40)
    expect(result[1]).toBeNull()
    expect(result[2]?.reps).toBe(8)
  })

  it('returns null for sets beyond last time', () => {
    const current = Array.from({ length: 5 }, () => set('normal', null, null))
    expect(matchPrevious(last, current).map((p) => p?.reps ?? null)).toEqual([8, 7, 6, null, null])
  })

  it('handles an exercise never done before', () => {
    expect(matchPrevious([], [set('normal', null, null)])).toEqual([null])
  })
})

describe('volume', () => {
  it('is kg × reps for working sets', () => {
    expect(setVolume(set('normal', 100, 5), 'weight_reps')).toBe(500)
  })
  it('ignores warm-ups', () => {
    expect(setVolume(set('warmup', 60, 10), 'weight_reps')).toBe(0)
  })
  it('counts only added load for bodyweight, and nothing for assisted sets', () => {
    expect(setVolume(set('normal', 10, 8), 'bodyweight')).toBe(80)
    expect(setVolume(set('normal', -20, 8), 'bodyweight')).toBe(0)
  })
  it('sums a session by hand-checked numbers', () => {
    // 60×10 warm-up excluded; 100×5 + 100×5 + 90×8 = 1720; cardio adds nothing
    const sets = [
      { set: set('warmup', 60, 10), tracking: 'weight_reps' as const },
      { set: set('normal', 100, 5), tracking: 'weight_reps' as const },
      { set: set('normal', 100, 5), tracking: 'weight_reps' as const },
      { set: set('drop', 90, 8), tracking: 'weight_reps' as const },
      { set: { ...set('normal', null, null), duration_seconds: 600, distance_km: 2 }, tracking: 'cardio' as const },
    ]
    expect(totalVolume(sets)).toBe(1720)
    expect(workingSetCount(sets.map((s) => s.set))).toBe(4)
  })
})

describe('hasValues', () => {
  it('needs kg and reps for weighted sets, only reps for bodyweight', () => {
    expect(hasValues(set('normal', 50, null), 'weight_reps')).toBe(false)
    expect(hasValues(set('normal', null, 12), 'bodyweight')).toBe(true)
  })
})

describe('differsFromRoutine', () => {
  const routine = [
    { exercise_id: 'a', superset_group: null, set_types: ['normal', 'normal'] as SetType[] },
    { exercise_id: 'b', superset_group: null, set_types: ['normal'] as SetType[] },
  ]
  it('is false for the same structure', () => {
    expect(differsFromRoutine(structuredClone(routine), routine)).toBe(false)
  })
  it('detects added sets, swapped exercises and reordering', () => {
    expect(differsFromRoutine([routine[0]!, { ...routine[1]!, set_types: ['normal', 'normal'] }], routine)).toBe(true)
    expect(differsFromRoutine([routine[0]!, { ...routine[1]!, exercise_id: 'c' }], routine)).toBe(true)
    expect(differsFromRoutine([routine[1]!, routine[0]!], routine)).toBe(true)
  })
})
