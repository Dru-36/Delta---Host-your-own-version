import { describe, expect, it } from 'vitest'
import { arcOffset, bandArc, bandColor, CIRC, dialLabel, fillFraction } from './dialMath'

describe('dial maths', () => {
  it('fills a share of the ring', () => {
    expect(fillFraction(10.5, 21)).toBe(0.5)
    expect(fillFraction(30, 21)).toBe(1)
    expect(fillFraction(-2, 21)).toBe(0)
    expect(fillFraction(null, 21)).toBe(0)
    expect(fillFraction(NaN, 100)).toBe(0)
  })
  it('offsets the dash by the unfilled part', () => {
    expect(arcOffset(0)).toBeCloseTo(CIRC)
    expect(arcOffset(1)).toBeCloseTo(0)
    expect(arcOffset(0.25)).toBeCloseTo(CIRC * 0.75)
    expect(arcOffset(2)).toBeCloseTo(0)
  })
  it('places a target band', () => {
    const { dash, offset } = bandArc(10.5, 21, 21)
    expect(offset).toBeCloseTo(-CIRC / 2)
    expect(parseFloat(dash)).toBeCloseTo(CIRC / 2)
    expect(parseFloat(bandArc(15, 5, 21).dash)).toBe(0)
  })
  it('colours by band', () => {
    expect(bandColor('green')).toBe('var(--recovery-green)')
    expect(bandColor('red')).toBe('var(--recovery-red)')
  })
  it('words the label', () => {
    expect(dialLabel('Recovery', { value: '39', percent: true, band: 'yellow' })).toBe('Recovery 39 percent, yellow')
    expect(dialLabel('Strain', { value: '11.2', max: 21, target: { low: 10.2, high: 13 } })).toBe('Strain 11.2 of 21, target 10 to 13')
    expect(dialLabel('Sleep', { value: null })).toBe('Sleep, no data')
    expect(dialLabel('Recovery', { value: null, calibrating: { nights: 3, needed: 7 } })).toBe('Recovery calibrating, 3 of 7 nights')
  })
})
