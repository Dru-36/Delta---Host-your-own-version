import { describe, expect, it } from 'vitest'
import type { SetType } from '../../db/types'
import { platesPerSide } from './plates'
import type { SetValues } from './sets'
import { detectStall } from './stall'
import { warmupSets } from './warmups'

const set = (weight_kg: number, reps: number, set_type: SetType = 'normal'): SetValues => ({
  set_type,
  weight_kg,
  reps,
  duration_seconds: null,
  distance_km: null,
})

describe('platesPerSide', () => {
  it('loads the heaviest plates first', () => {
    expect(platesPerSide(100)).toEqual({ perSide: [25, 15], leftover: 0 })
    expect(platesPerSide(62.5)).toEqual({ perSide: [20, 1.25], leftover: 0 })
  })

  it('is empty for the bar alone and null below it', () => {
    expect(platesPerSide(20)).toEqual({ perSide: [], leftover: 0 })
    expect(platesPerSide(15)).toBeNull()
  })

  it('reports what the plates can’t make up', () => {
    expect(platesPerSide(61)).toEqual({ perSide: [20], leftover: 1 })
  })
})

describe('warmupSets', () => {
  it('ramps a barbell lift from the empty bar', () => {
    expect(warmupSets(100, 'barbell', 2.5)).toEqual([
      { weight_kg: 20, reps: 10 },
      { weight_kg: 40, reps: 5 },
      { weight_kg: 60, reps: 3 },
      { weight_kg: 80, reps: 2 },
    ])
  })

  it('rounds down and drops steps that repeat or reach the working weight', () => {
    expect(warmupSets(40, 'barbell', 2.5)).toEqual([
      { weight_kg: 20, reps: 10 },
      { weight_kg: 22.5, reps: 3 },
      { weight_kg: 30, reps: 2 },
    ])
    expect(warmupSets(20, 'barbell', 2.5)).toEqual([])
  })

  it('ramps other equipment in two steps', () => {
    expect(warmupSets(30, 'dumbbell', 2.5)).toEqual([
      { weight_kg: 15, reps: 8 },
      { weight_kg: 22.5, reps: 4 },
    ])
    expect(warmupSets(2.5, 'dumbbell', 2.5)).toEqual([])
  })
})

describe('detectStall', () => {
  const at = (kg: number, reps: number) => [set(kg / 2, 10, 'warmup'), set(kg, reps), set(kg, reps)]

  it('flags three sessions without a better 1RM and suggests 90%, rounded down to the step', () => {
    const history = [at(80, 6), at(80, 7), at(80, 8), at(80, 8), at(80, 7), at(80, 8)]
    expect(detectStall(history, 2.5)).toEqual({ sessions: 3, deloadKg: 70 })
    const heavy = [at(100, 5), at(100, 5), at(100, 5), at(100, 5), at(100, 4), at(100, 5)]
    expect(detectStall(heavy, 2.5)?.deloadKg).toBe(90)
  })

  it('is quiet while the 1RM is still climbing', () => {
    expect(detectStall([at(80, 6), at(80, 7), at(80, 8), at(80, 8), at(80, 8), at(80, 9)], 2.5)).toBeNull()
  })

  it('needs two full windows of history', () => {
    expect(detectStall([at(80, 8), at(80, 8), at(80, 8), at(80, 8), at(80, 8)], 2.5)).toBeNull()
  })

  it('doesn’t flag a lift that is already deloaded', () => {
    expect(detectStall([at(80, 8), at(80, 8), at(80, 8), at(80, 8), at(80, 8), at(72.5, 8)], 2.5)).toBeNull()
  })
})
