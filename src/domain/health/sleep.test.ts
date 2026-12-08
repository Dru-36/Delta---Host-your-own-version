import { describe, expect, it } from 'vitest'
import { sleepDebtMin, sleepNeedHours, sleepNight, sleepPerformance, sleepStages } from './sleep'
import { blankDay, typicalDay } from './testDays'

describe('sleep', () => {
  it('reads a night from the row, with efficiency from Google or asleep ÷ in bed', () => {
    const n = sleepNight(typicalDay('2026-10-20', 0))!
    expect(n).toMatchObject({ asleepMin: 444, inBedMin: 480, efficiency: 0.925, staged: true })
    const unstaged = sleepNight(
      blankDay('2026-10-20', { sleep_minutes_asleep: 420, sleep_minutes_in_period: 480 }),
    )!
    expect(unstaged.efficiency).toBeCloseTo(0.875, 9)
    expect(unstaged.staged).toBe(false)
    expect(sleepNight(blankDay('2026-10-20'))).toBeNull()
    expect(sleepNight(null)).toBeNull()
  })

  it('takes the need from the upper quartile of recent nights, floored by age and capped at 9.5 h', () => {
    expect(sleepNeedHours([7, 7, 7], 35)).toBe(8) // too few nights
    expect(sleepNeedHours([], 70)).toBe(7.5) // review: 7.5 h from 65
    expect(sleepNeedHours([], 16)).toBe(9)
    expect(sleepNeedHours([7, 8, 8.5, 9, 9, 9, 9, 9], 35)).toBeCloseTo(9, 9)
    expect(sleepNeedHours([6, 6, 6, 6, 6, 6, 6, 6], 35)).toBe(8) // floor
    expect(sleepNeedHours([10, 10, 10, 10, 10, 10, 10], 35)).toBe(9.5) // cap
  })

  it('scores performance as Pulse does on a staged night with a regularity value', () => {
    const night = sleepNight(typicalDay('2026-10-20', 0))!
    const p = sleepPerformance(night, 8, 0.9)
    // duration 444/480 = 92.5; efficiency 92.5; restorative (174/444)/0.5 = 78.4 × deep factor 1
    // (66/444 = 14.9 % ≥ 13 %); consistency 90.
    const restorative = (174 / 444 / 0.5) * 100
    expect(p.score).toBeCloseTo(0.5 * 92.5 + 0.2 * 92.5 + 0.2 * restorative + 0.1 * 90, 1)
    expect(p.hoursVsNeedPct).toBeCloseTo(92.5, 9)
    expect(p.components.map((c) => c.key)).toEqual([
      'duration',
      'efficiency',
      'restorative',
      'consistency',
    ])
  })

  it('drops the restorative and consistency terms when missing, instead of scoring them as 0 or 50', () => {
    const night = sleepNight(
      blankDay('2026-10-20', { sleep_minutes_asleep: 480, sleep_efficiency_pct: 90 }),
    )!
    const p = sleepPerformance(night, 8, null)
    expect(p.components.map((c) => c.key)).toEqual(['duration', 'efficiency'])
    expect(p.score).toBeCloseTo((0.5 * 100 + 0.2 * 90) / 0.7, 1)
  })

  it('halves the restorative score when deep sleep is absent', () => {
    const base = typicalDay('2026-10-20', 0)
    const noDeep = sleepNight({ ...base, sleep_deep_minutes: 0, sleep_rem_minutes: 174 })!
    const withDeep = sleepNight(base)!
    const r = (n: typeof noDeep) =>
      sleepPerformance(n, 8, null).components.find((c) => c.key === 'restorative')!.score
    expect(r(noDeep)).toBeCloseTo(r(withDeep) / 2, 6)
  })

  it('summarises stages as shares of minutes asleep', () => {
    const s = sleepStages(sleepNight(typicalDay('2026-10-20', 0))!)!
    expect(s.deepPct + s.lightPct + s.remPct).toBeCloseTo(100, 9)
    expect(s.remPct).toBeCloseTo((108 / 444) * 100, 9)
    expect(
      sleepStages(sleepNight(blankDay('2026-10-20', { sleep_minutes_asleep: 400 }))!),
    ).toBeNull()
  })

  it('carries 80 % of debt a night and clears it below 10 minutes', () => {
    expect(sleepDebtMin([480, 480], 8)).toBe(0)
    expect(sleepDebtMin([360], 8)).toBe(120) // the whole shortfall counts at once
    expect(sleepDebtMin([360, 480], 8)).toBeCloseTo(96, 9)
    expect(sleepDebtMin([360, 360], 8)).toBeCloseTo(216, 9)
    expect(sleepDebtMin([475], 8)).toBe(0)
    expect(sleepDebtMin([360, null, 600], 8)).toBe(0)
  })
})
