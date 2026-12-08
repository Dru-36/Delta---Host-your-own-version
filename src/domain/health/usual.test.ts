import { describe, expect, it } from 'vitest'
import { addDays } from '../dates'
import { rate, trendVs, usualOf, usualPerDay } from './usual'
import type { HealthDayInput } from './types'

const day = (date: string, steps: number | null) => ({ date, steps }) as unknown as HealthDayInput

describe('usualOf', () => {
  it('averages the 30 days before the date, not the date itself', () => {
    const days = Array.from({ length: 40 }, (_, i) => day(addDays('2026-11-02', -i), i === 0 ? 99999 : 1000 + i))
    // Days 1..30 before: 1001..1030, mean 1015.5.
    expect(usualOf(days, '2026-11-02', (d) => d.steps)).toBeCloseTo(1015.5)
  })
  it('needs five readings', () => {
    const days = [1, 2, 3, 4].map((i) => day(addDays('2026-11-02', -i), 5000))
    expect(usualOf(days, '2026-11-02', (d) => d.steps)).toBeNull()
  })
})

describe('usualPerDay', () => {
  it('counts days without an entry as zero', () => {
    expect(usualPerDay({ '2026-11-01': 60, '2026-10-30': 30 }, '2026-11-02')).toBeCloseTo(3)
  })
})

describe('trendVs', () => {
  it('is level within 3 % of the usual', () => {
    expect(trendVs(51, 50)).toBe('level')
    expect(trendVs(52, 50)).toBe('up')
    expect(trendVs(47, 50)).toBe('down')
    expect(trendVs(null, 50)).toBeNull()
  })
  it('takes an absolute tolerance near zero', () => {
    expect(trendVs(0.1, 0, 0.2)).toBe('level')
    expect(trendVs(0.3, 0, 0.2)).toBe('up')
  })
})

describe('rate', () => {
  it('uses the approved cut-offs', () => {
    expect(rate('hoursVsNeed', 69)).toBe('low')
    expect(rate('hoursVsNeed', 70)).toBe('sufficient')
    expect(rate('hoursVsNeed', 90)).toBe('optimal')
    expect(rate('consistency', 79)).toBe('sufficient')
    expect(rate('efficiency', 93)).toBe('optimal')
    expect(rate('restorative', 29)).toBe('low')
    expect(rate('restorative', null)).toBeNull()
  })
})
