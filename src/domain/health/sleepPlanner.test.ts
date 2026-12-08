import { describe, expect, it } from 'vitest'
import { clockLabel, sleepPlan, type SleepPlannerInput, type WakeNight } from './sleepPlanner'

// 2026-10-19 is a Monday.
const weekdayNights: WakeNight[] = [
  '2026-10-19',
  '2026-10-20',
  '2026-10-21',
  '2026-10-22',
  '2026-10-23',
].map((date) => ({
  date,
  wakeMin: 7 * 60,
  efficiency: 0.9,
}))
const weekendNights: WakeNight[] = ['2026-10-17', '2026-10-18'].map((date) => ({
  date,
  wakeMin: 9 * 60,
  efficiency: 0.8,
}))

const input = (over: Partial<SleepPlannerInput> = {}): SleepPlannerInput => ({
  needHours: 8,
  strain: null,
  meanStrain28: null,
  debtMin: 0,
  nights: weekdayNights,
  wakeDate: '2026-10-26', // a Monday
  ...over,
})

describe('sleep planner', () => {
  it('works back from the typical wake time: need ÷ efficiency in bed', () => {
    const p = sleepPlan(input())
    expect(p.needMin).toBe(480)
    expect(p.wakeMin).toBe(420)
    expect(p.efficiency).toBe(0.9)
    // 100 %: 480 / 0.9 = 533.3 min in bed → 07:00 − 8:53 = 22:07. 85 %: 453.3 → 23:27. 70 %: 373.3 → 00:47.
    expect(p.plans.map((x) => x.share)).toEqual([1, 0.85, 0.7])
    expect(p.plans.map((x) => x.bedtime)).toEqual(['22:07', '23:27', '00:47'])
    expect(p.plans[0]!.inBedMin).toBeCloseTo(533.33, 1)
    expect(p.plans[0]!.bedtimeMin).toBeCloseTo(420 - 533.33, 1)
  })

  it('adds 3 minutes per strain point above the 28-day mean, and a capped share of debt', () => {
    expect(sleepPlan(input({ strain: 15, meanStrain28: 10 })).parts.strainMin).toBeCloseTo(15, 9)
    expect(sleepPlan(input({ strain: 8, meanStrain28: 10 })).parts.strainMin).toBe(0)
    expect(sleepPlan(input({ debtMin: 100 })).parts.debtMin).toBe(20)
    expect(sleepPlan(input({ debtMin: 600 })).parts.debtMin).toBe(60)
    expect(sleepPlan(input({ strain: 15, meanStrain28: 10, debtMin: 100 })).needMin).toBeCloseTo(
      515,
      9,
    )
  })

  it('uses weekend wake times for a weekend morning', () => {
    const nights = [...weekendNights, ...weekdayNights]
    expect(sleepPlan(input({ nights, wakeDate: '2026-10-25' })).wakeMin).toBe(540)
    expect(sleepPlan(input({ nights, wakeDate: '2026-10-26' })).wakeMin).toBe(420)
    // Efficiency is the median over every recent night.
    expect(sleepPlan(input({ nights })).efficiency).toBe(0.9)
  })

  it('plans nothing without nights, and defaults efficiency to 0.9', () => {
    const p = sleepPlan(input({ nights: [] }))
    expect(p.plans).toEqual([])
    expect(p.efficiency).toBe(0.9)
  })

  it('formats clock times across midnight', () => {
    expect(clockLabel(-80)).toBe('22:40')
    expect(clockLabel(0)).toBe('00:00')
    expect(clockLabel(1439.6)).toBe('00:00')
  })
})
