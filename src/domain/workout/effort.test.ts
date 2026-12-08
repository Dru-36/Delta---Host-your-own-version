import { describe, expect, it } from 'vitest'
import type { SetType } from '../../db/types'
import { allEasy, averageRir, effortLabel, rpeOf } from './effort'

const s = (rir: number | null | undefined, set_type: SetType = 'normal') => ({ set_type, rir })

describe('effort', () => {
  it('labels reps in reserve, with failure and the open top option named', () => {
    expect(effortLabel(0)).toBe('Failure')
    expect(effortLabel(2)).toBe('RIR 2')
    expect(effortLabel(5)).toBe('RIR 5+')
  })

  it('converts to RPE', () => {
    expect(rpeOf(0)).toBe(10)
    expect(rpeOf(2)).toBe(8)
  })

  it('averages rated working sets only', () => {
    expect(averageRir([s(1), s(2), s(null), s(5, 'warmup')])).toBe(1.5)
    expect(averageRir([s(undefined), s(4, 'warmup')])).toBeNull()
  })

  it('calls a session easy only when every working set was rated easy', () => {
    expect(allEasy([s(3), s(4), s(0, 'warmup')])).toBe(true)
    expect(allEasy([s(3), s(2)])).toBe(false)
    expect(allEasy([s(3), s(null)])).toBe(false)
    expect(allEasy([s(3, 'warmup')])).toBe(false)
  })
})
