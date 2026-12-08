import { describe, expect, it } from 'vitest'
import { driverYears, paceText, weekLabel } from './pulseAgeFormat'

describe('pulse age format', () => {
  it('labels a week as a short range', () => {
    expect(weekLabel('2026-10-19')).toBe('19 – 25 Oct')
    expect(weekLabel('2026-09-28')).toMatch(/^28 Sept? – 4 Oct$/)
  })
  it('shows the true pace, not a clamped one', () => {
    expect(paceText(-3.4)).toBe('−3.4×')
    expect(paceText(0.8)).toBe('0.8×')
  })
  it('signs driver years', () => {
    expect(driverYears(1)).toBe('+1.0 yrs')
    expect(driverYears(-0.5)).toBe('−0.5 yrs')
  })
})
