import { describe, expect, it } from 'vitest'
import { gymOf } from './gym'
import { platesPerSide } from './plates'
import { warmupSets } from './warmups'

describe('gymOf', () => {
  it('falls back to the defaults when unset or out of range', () => {
    expect(gymOf(null)).toEqual({ barKg: 20, platesKg: [25, 20, 15, 10, 5, 2.5, 1.25] })
    expect(gymOf({ bar_kg: 99, plates_kg: 'x' })).toEqual(gymOf(null))
  })

  it('takes your bar and plates (heaviest first, no repeats)', () => {
    expect(gymOf({ bar_kg: 15, plates_kg: [5, 20, 20, 10, 'x', 0] })).toEqual({
      barKg: 15,
      platesKg: [20, 10, 5],
    })
  })

  it('drives plate maths and barbell warm-ups', () => {
    const gym = gymOf({ bar_kg: 15, plates_kg: [20, 10, 5] })
    expect(platesPerSide(75, gym.barKg, gym.platesKg)).toEqual({ perSide: [20, 10], leftover: 0 })
    expect(warmupSets(60, 'barbell', 2.5, gym.barKg)[0]).toEqual({ weight_kg: 15, reps: 10 })
  })
})
