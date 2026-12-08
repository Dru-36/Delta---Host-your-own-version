import { describe, expect, it } from 'vitest'
import { acwr, strainTarget } from './strainTarget'

const days = (n: number, v: number | null) => Array.from({ length: n }, () => v)

describe('strain target', () => {
  it('scales the 28-day mean by the Recovery band (Pulse’s worked examples)', () => {
    expect(strainTarget(days(28, 12), 'green')).toMatchObject({
      low: 12,
      high: 15,
      base: 12,
      coldStart: false,
    })
    expect(strainTarget(days(28, 12), 'yellow')).toMatchObject({
      low: expect.closeTo(9.6, 9),
      high: 12,
    })
    expect(strainTarget(days(28, 12), 'red')).toMatchObject({ low: 6, high: 9 })
  })

  it('uses the cold-start range with fewer than 14 days of strain', () => {
    expect(strainTarget(days(13, 12), 'green')).toMatchObject({
      low: 14,
      high: 18,
      base: null,
      coldStart: true,
    })
    expect(strainTarget([...days(15, null), ...days(13, 12)], 'red')).toMatchObject({
      low: 6,
      high: 10,
    })
  })

  it('clamps to 4–19 and keeps the range at least 2 wide', () => {
    expect(strainTarget(days(28, 21), 'green')).toMatchObject({ low: 17, high: 19 })
    expect(strainTarget(days(28, 3), 'red')).toMatchObject({ low: 4, high: 6 })
  })

  it('stands in the yellow band while Recovery is calibrating', () => {
    expect(strainTarget(days(28, 12), null)).toMatchObject({
      band: 'yellow',
      recoveryKnown: false,
      high: 12,
    })
  })

  it('computes an uncoupled ACWR on linear load: 7 days against the 21 before', () => {
    expect(acwr([...days(21, 50), ...days(7, 100)])).toBeCloseTo(2, 9)
    expect(acwr([...days(21, 50), ...days(7, 50)])).toBeCloseTo(1, 9)
    expect(acwr(days(10, 50))).toBeNull() // too few chronic days
    expect(acwr([...days(21, 0), ...days(7, 50)])).toBeNull()
  })

  it('caps the upper bound at the base when linear load spikes, and never lifts on a taper', () => {
    const strain = days(28, 12)
    const spike = strainTarget(strain, 'green', [...days(21, 50), ...days(7, 100)])
    expect(spike).toMatchObject({ low: 10, high: 12, capped: true })
    expect(spike.acwr).toBeCloseTo(2, 9)
    const taper = strainTarget(strain, 'green', [...days(21, 100), ...days(7, 40)])
    expect(taper).toMatchObject({ low: 12, high: 15, capped: false })
  })
})
