import { describe, expect, it } from 'vitest'
import { fitnessCategory, fitnessLevel, referenceVo2max, vo2maxPercentile } from './fitnessLevel'
import { blankDay, PROFILE } from './testDays'

describe('fitness level', () => {
  it('looks VO2 max up in the FRIEND table for age decade and sex', () => {
    expect(vo2maxPercentile(42.4, 35, 'male')).toBe(50)
    expect(vo2maxPercentile(49.2, 35, 'male')).toBe(75)
    expect(vo2maxPercentile(45.8, 33, 'male')).toBeCloseTo(62.5, 9) // halfway 50–75
    expect(vo2maxPercentile(56.0, 25, 'female')).toBe(95)
    expect(vo2maxPercentile(10, 45, 'female')).toBe(5) // clamped
    expect(vo2maxPercentile(48.0, 17, 'male')).toBe(50) // under 20 uses 20–29
    expect(vo2maxPercentile(24.4, 85, 'male')).toBe(50) // 80+ uses 70–79
  })

  it('names the category from the percentile', () => {
    expect([5, 20, 40, 60, 80].map(fitnessCategory)).toEqual([
      'poor',
      'fair',
      'good',
      'excellent',
      'superior',
    ])
  })

  it('gives the 75th-percentile reference, smooth across decade birthdays', () => {
    expect(referenceVo2max(35, 'male')).toBe(49.2)
    expect(referenceVo2max(40, 'male')).toBeCloseTo((49.2 + 45.0) / 2, 9)
  })

  it('uses the newest VO2 max within a year and flags it stale after 90 days', () => {
    const days = [
      blankDay('2026-03-01', { vo2_max: 40 }),
      blankDay('2026-06-01', { vo2_max: 44 }),
      blankDay('2026-10-20'),
    ]
    const r = fitnessLevel(days, '2026-10-25', PROFILE)
    expect(r).toMatchObject({
      status: 'ok',
      vo2max: 44,
      measuredOn: '2026-06-01',
      stale: true,
      category: 'good',
    })
    const fresh = fitnessLevel(
      [...days, blankDay('2026-10-10', { vo2_max: 47 })],
      '2026-10-25',
      PROFILE,
    )
    expect(fresh).toMatchObject({ vo2max: 47, stale: false })
  })

  it('says it needs VO2 max, or the profile, instead of guessing', () => {
    expect(fitnessLevel([blankDay('2026-10-20')], '2026-10-25', PROFILE)).toEqual({
      status: 'needs-vo2max',
    })
    expect(fitnessLevel([blankDay('2025-01-01', { vo2_max: 44 })], '2026-10-25', PROFILE)).toEqual({
      status: 'needs-vo2max',
    })
    const days = [blankDay('2026-10-20', { vo2_max: 44 })]
    expect(
      fitnessLevel(days, '2026-10-25', { ...PROFILE, sex: null, date_of_birth: null }),
    ).toEqual({
      status: 'needs-profile',
      missing: ['sex', 'date_of_birth'],
    })
  })
})
