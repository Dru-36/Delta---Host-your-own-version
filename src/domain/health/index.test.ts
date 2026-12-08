import { describe, expect, it } from 'vitest'
import { scoreDay, scoreTrend } from './index'
import { blankDay, PROFILE, typicalDays } from './testDays'

const END = '2026-10-25'

describe('scoreDay', () => {
  it('scores all three dials and the cards from 40 ordinary days', () => {
    const days = typicalDays(END, 40, (i) => (i === 39 ? { vo2_max: 45 } : {}))
    const s = scoreDay(days, END, PROFILE)
    expect(s.recovery.status).toBe('scored')
    if (s.recovery.status === 'scored') {
      expect(s.recovery.score).toBeGreaterThan(30)
      expect(s.recovery.score).toBeLessThan(85)
      expect(s.recovery.drivers.length).toBe(5)
    }
    expect(s.sleep.performance!.score).toBeGreaterThan(80)
    expect(s.sleep.regularity!.display).toBeCloseTo(100, 6)
    expect(s.sleep.stages).not.toBeNull()
    expect(s.strain.value).toBeGreaterThan(0)
    expect(s.strain.target.coldStart).toBe(false)
    expect(s.planner.plans.map((p) => p.bedtime)).toHaveLength(3)
    expect(s.healthMonitor.inRange).toBe(5)
    expect(s.fitness.status).toBe('ok')
    expect(s.pulseAge.status).toBe('ok')
    expect(s.coach).toMatch(/strain/)
  })

  it('uses your own sleep need when set, else learns it from your nights', () => {
    const days = typicalDays(END, 40)
    expect(scoreDay(days, END, { ...PROFILE, sleep_need_hours: 9 }).sleep.needHours).toBe(9)
    expect(scoreDay(days, END, PROFILE).sleep.needHours).not.toBe(9)
    // Out of range is ignored, as if unset.
    expect(scoreDay(days, END, { ...PROFILE, sleep_need_hours: 3 }).sleep.needHours).toBe(scoreDay(days, END, PROFILE).sleep.needHours)
  })

  it('calibrates on a fresh account: 3 of 7 nights', () => {
    const s = scoreDay(typicalDays(END, 4), END, PROFILE)
    expect(s.recovery).toEqual({
      status: 'calibrating',
      nights: 3,
      needed: 7,
      reason: 'too-few-nights',
    })
    expect(s.strain.target).toMatchObject({ coldStart: true, recoveryKnown: false })
    expect(s.coach).toBe('Recovery is calibrating (3 of 7 nights). Aim for 10–14 strain.')
  })

  it('renders empty states for a day without data', () => {
    const s = scoreDay([...typicalDays('2026-10-24', 20), blankDay(END)], END, PROFILE)
    expect(s.recovery).toMatchObject({ status: 'calibrating', reason: 'no-hrv-tonight' })
    expect(s.sleep.night).toBeNull()
    expect(s.sleep.performance).toBeNull()
    expect(s.strain.value).toBeNull()
    expect(s.healthMonitor.measured).toBe(0)
    expect(s.fitness).toEqual({ status: 'needs-vo2max' })
    const none = scoreDay([], END, PROFILE)
    expect(none.recovery).toMatchObject({ status: 'calibrating', nights: 0 })
    expect(none.planner.plans).toEqual([])
  })

  it('ignores rows after the date and is deterministic', () => {
    const days = typicalDays('2026-10-30', 45)
    const a = scoreDay(days, END, PROFILE)
    const b = scoreDay(days.filter((d) => d.date <= END).reverse(), END, PROFILE)
    expect(a).toEqual(b)
  })
})

describe('scoreTrend', () => {
  it('gives one point per day, oldest first, matching scoreDay', () => {
    const days = typicalDays(END, 40)
    const t = scoreTrend(days, END, 30, PROFILE)
    expect(t).toHaveLength(30)
    expect(t[29]!.date).toBe(END)
    const day = scoreDay(days, END, PROFILE)
    expect(t[29]!.recovery).toBe(day.recovery.status === 'scored' ? day.recovery.score : null)
    expect(t[29]!.strain).toBe(day.strain.value)
    expect(t[0]!.recovery).not.toBeNull() // 11 days in: past the 7-night gate
  })
})
