import { describe, expect, it } from 'vitest'
import { addDays } from '../dates'
import { ACTIVITY, activityDay, hasSteps, stepsGoal, type ActivityInput } from './activity'

const day = (date: string, steps: number | null, azm: number | null = null): ActivityInput => ({ date, steps, active_zone_minutes: azm })

/** `n` days before `date`, each with `steps`. */
const priorDays = (date: string, n: number, steps: number) => Array.from({ length: n }, (_, i) => day(addDays(date, -(i + 1)), steps))

// 2026-11-14 is a Saturday; its week runs Mon 9 to Sun 15 Nov.
const SAT = '2026-11-14'

describe('activityDay', () => {
  it('reads the date’s steps against the goal', () => {
    const a = activityDay([day(SAT, 8412)], SAT, SAT, 10_000)
    expect(a.steps).toBe(8412)
    expect(a.pct).toBeCloseTo(0.8412)
    expect(a.met).toBe(false)
  })

  it('counts exactly the goal as met and caps the bar at full', () => {
    expect(activityDay([day(SAT, 10_000)], SAT, SAT, 10_000).met).toBe(true)
    const over = activityDay([day(SAT, 14_000)], SAT, SAT, 10_000)
    expect(over.met).toBe(true)
    expect(over.pct).toBe(1)
  })

  it('handles a day without steps', () => {
    const a = activityDay([day(SAT, null)], SAT, SAT, 10_000)
    expect(a.steps).toBeNull()
    expect(a.pct).toBe(0)
    expect(a.met).toBe(false)
  })

  it('takes usual from prior days only, leaving out the date itself', () => {
    const days = [...priorDays(SAT, 10, 8000), day(SAT, 30_000)]
    expect(activityDay(days, SAT, SAT, 10_000).usual).toBe(8000)
  })

  it('needs 7 prior days with steps for usual', () => {
    expect(activityDay(priorDays(SAT, 6, 8000), SAT, SAT, 10_000).usual).toBeNull()
    expect(activityDay(priorDays(SAT, 7, 8000), SAT, SAT, 10_000).usual).toBe(8000)
  })

  it('ignores prior days without steps and anything over 30 days back', () => {
    const days = [...priorDays(SAT, 7, 8000), day(addDays(SAT, -8), null), day(addDays(SAT, -31), 50_000)]
    expect(activityDay(days, SAT, SAT, 10_000).usual).toBe(8000)
  })

  it('rounds usual to the nearest 100', () => {
    const days = [...priorDays(SAT, 6, 7900), day(addDays(SAT, -7), 8240)]
    // (6 × 7900 + 8240) / 7 = 7948.6 → 7900
    expect(activityDay(days, SAT, SAT, 10_000).usual).toBe(7900)
  })

  it('runs the week Monday to Sunday and marks the date and future days', () => {
    const a = activityDay([day(SAT, 8000)], SAT, SAT, 10_000)
    expect(a.week.map((d) => d.date)).toEqual(['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15'])
    expect(a.week[5]!.isDate).toBe(true)
    expect(a.week[6]!.future).toBe(true)
    expect(a.week.filter((d) => d.future)).toHaveLength(1)
  })

  it('puts a Sunday at the end of its own week', () => {
    const sun = '2026-11-15'
    const a = activityDay([], sun, sun, 10_000)
    expect(a.week[0]!.date).toBe('2026-11-09')
    expect(a.week[6]!.date).toBe(sun)
    expect(a.week[6]!.isDate).toBe(true)
  })

  it('sums zone minutes from Monday through the date, not after it', () => {
    const days = [day('2026-11-08', 0, 99), day('2026-11-09', 0, 20), day('2026-11-11', 0, 22), day('2026-11-12', 0, 30), day('2026-11-13', 0, 40)]
    expect(activityDay(days, '2026-11-12', SAT, 10_000).azmWeek).toBe(72)
    expect(activityDay(days, '2026-11-12', SAT, 10_000).azmTarget).toBe(ACTIVITY.azmWeeklyTarget)
  })

  it('marks met days in the week', () => {
    const a = activityDay([day('2026-11-09', 11_000), day('2026-11-10', 9_000)], SAT, SAT, 10_000)
    expect(a.week[0]!.met).toBe(true)
    expect(a.week[1]!.met).toBe(false)
  })
})

describe('stepsGoal', () => {
  it('uses the setting in range, else the default', () => {
    expect(stepsGoal(null)).toBe(10_000)
    expect(stepsGoal(undefined)).toBe(10_000)
    expect(stepsGoal(8000)).toBe(8000)
    expect(stepsGoal(500)).toBe(10_000)
    expect(stepsGoal(200_000)).toBe(10_000)
  })
})

describe('hasSteps', () => {
  it('is true only when some day has steps', () => {
    expect(hasSteps([day(SAT, null)])).toBe(false)
    expect(hasSteps([day(SAT, null), day('2026-11-13', 0)])).toBe(true)
  })
})
