import { describe, expect, it } from 'vitest'
import { mostTrainedLifts, weeklyVolume, type LiftSession } from './series'
import type { SetValues } from './sets'

const set = (weight_kg: number | null, reps: number | null, set_type: SetValues['set_type'] = 'normal'): SetValues =>
  ({ weight_kg, reps, set_type, distance_km: null, duration_seconds: null }) as SetValues
const lift = (exerciseId: string, date: string, sets: SetValues[], tracking: LiftSession['tracking'] = 'weight_reps'): LiftSession => ({ exerciseId, tracking, date, sets })

describe('mostTrainedLifts', () => {
  it('ranks weight-and-reps lifts by working sets in range, ties to the most recent', () => {
    const entries = [
      lift('bench', '2026-10-01', [set(60, 8), set(60, 8), set(40, 10, 'warmup')]),
      lift('squat', '2026-10-02', [set(100, 5), set(100, 5)]),
      lift('row', '2026-10-03', [set(50, 10)]),
      lift('pullup', '2026-10-03', [set(0, 10), set(0, 10), set(0, 10)], 'bodyweight'),
      lift('run', '2026-10-03', [set(null, null)], 'cardio'),
      lift('deadlift', '2026-08-01', [set(140, 5), set(140, 5), set(140, 5)]),
    ]
    // Bench and squat tie on 2 working sets (the warm-up doesn't count); squat was trained later.
    expect(mostTrainedLifts(entries, '2026-09-01')).toEqual(['squat', 'bench', 'row'])
    expect(mostTrainedLifts(entries, null, 1)).toEqual(['deadlift'])
  })

  it('leaves out a lift with no set an estimated 1RM can use', () => {
    expect(mostTrainedLifts([lift('calf', '2026-10-01', [set(80, 20), set(80, 20)]), lift('bench', '2026-10-01', [set(60, 8)])], null)).toEqual(['bench'])
  })
})

describe('weeklyVolume', () => {
  it('sums working volume per Monday-first week, with empty weeks through until', () => {
    const entries = [
      lift('bench', '2026-10-05', [set(60, 10), set(20, 10, 'warmup')]),
      lift('squat', '2026-10-11', [set(100, 5)]),
      lift('pullup', '2026-10-21', [set(10, 8)], 'bodyweight'),
      lift('run', '2026-10-21', [set(null, null)], 'cardio'),
    ]
    expect(weeklyVolume(entries, '2026-10-26')).toEqual([
      { week: '2026-10-05', volume: 1100 },
      { week: '2026-10-12', volume: 0 },
      { week: '2026-10-19', volume: 80 },
      { week: '2026-10-26', volume: 0 },
    ])
    expect(weeklyVolume([])).toEqual([])
  })
})
