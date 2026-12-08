import { describe, expect, it } from 'vitest'
import { niceScale, tickLabel } from './axis'

describe('niceScale', () => {
  it('lands ticks on round numbers around the data', () => {
    expect(niceScale(6600, 11399).ticks).toEqual([6000, 8000, 10000, 12000])
    expect(niceScale(80.3, 83.9).ticks).toEqual([80, 81, 82, 83, 84])
  })
  it('handles a flat series', () => {
    const s = niceScale(5, 5)
    expect(s.domain[0]).toBeLessThanOrEqual(5)
    expect(s.domain[1]).toBeGreaterThanOrEqual(5)
  })
  it('starts at zero for bars', () => {
    expect(niceScale(0, 21000).ticks[0]).toBe(0)
  })
})

describe('tickLabel', () => {
  it('abbreviates thousands', () => {
    expect(tickLabel(7000)).toBe('7k')
    expect(tickLabel(1500)).toBe('1.5k')
    expect(tickLabel(90)).toBe('90')
  })
})
