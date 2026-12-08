import { describe, expect, it } from 'vitest'
import { addDays, daysBetween, formatElapsed, toLocalDate, weekdayOf } from './dates'

describe('dates', () => {
  it('formats local dates without time-zone shift', () => {
    expect(toLocalDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })
  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
  it('counts days between dates', () => {
    expect(daysBetween('2026-10-01', '2026-10-22')).toBe(21)
  })
  it('gives the weekday', () => {
    expect(weekdayOf('2026-10-04')).toBe(0) // a Sunday
  })
  it('formats elapsed time', () => {
    expect(formatElapsed(65_000)).toBe('1:05')
    expect(formatElapsed(3_725_000)).toBe('1:02:05')
  })
})
