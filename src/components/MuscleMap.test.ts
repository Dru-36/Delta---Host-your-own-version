import { describe, expect, it } from 'vitest'
import { fmtSets, setsLabel, shadeStep } from './muscleMapShade'

describe('muscle map shading', () => {
  it('steps at 0, under 5, 5 and 10 sets', () => {
    expect([0, 0.5, 4.5, 5, 9.5, 10].map(shadeStep)).toEqual([0, 1, 1, 2, 2, 3])
  })
  it('formats sets', () => {
    expect(fmtSets(12)).toBe('12')
    expect(fmtSets(1.5)).toBe('1.5')
    expect(setsLabel(0)).toBe('no sets')
    expect(setsLabel(1)).toBe('1 set')
    expect(setsLabel(0.5)).toBe('0.5 sets')
    expect(setsLabel(12)).toBe('12 sets')
  })
})
