import { describe, expect, it } from 'vitest'
import { blankDay } from './testDays'
import { estimateVo2max, recentRestingHr } from './vo2Estimate'

describe('estimateVo2max', () => {
  it('is 15.3 × (208 − 0.7 × age) ÷ resting HR, to one decimal', () => {
    // 15.3 × 181.4 ÷ 55 = 50.46.
    expect(estimateVo2max(55, 38)).toBe(50.5)
    // 15.3 × 173 ÷ 70 = 37.81.
    expect(estimateVo2max(70, 50)).toBe(37.8)
  })

  it('is null without both inputs or outside 18–90 years and 30–110 bpm', () => {
    expect(estimateVo2max(null, 38)).toBeNull()
    expect(estimateVo2max(55, null)).toBeNull()
    expect(estimateVo2max(55, 17.9)).toBeNull()
    expect(estimateVo2max(55, 90.1)).toBeNull()
    expect(estimateVo2max(29, 38)).toBeNull()
    expect(estimateVo2max(111, 38)).toBeNull()
    expect(estimateVo2max(30, 18)).not.toBeNull()
    expect(estimateVo2max(110, 90)).not.toBeNull()
    expect(estimateVo2max(NaN, 38)).toBeNull()
  })
})

describe('recentRestingHr', () => {
  it('takes the median of the latest 7 days that have one, up to the date', () => {
    const days = [
      blankDay('2026-10-01', { resting_hr: 90 }),
      ...[50, 52, 54, 56, 58, 60].map((hr, i) => blankDay(`2026-10-1${i}`, { resting_hr: hr })),
      blankDay('2026-10-17', { resting_hr: null }),
      blankDay('2026-10-18', { resting_hr: 62 }),
      blankDay('2026-10-20', { resting_hr: 40 }),
    ]
    // 50 … 62, with the 1 Oct day the eighth back and the 20th after the date.
    expect(recentRestingHr(days, '2026-10-19')).toBe(56)
    expect(recentRestingHr(days.slice(0, 3), '2026-10-19')).toBe(52)
    expect(recentRestingHr([], '2026-10-19')).toBeNull()
  })
})
