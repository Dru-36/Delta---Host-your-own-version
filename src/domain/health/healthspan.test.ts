import { describe, expect, it } from 'vitest'
import { ageOn, shiftDate } from './days'
import { referenceVo2max } from './fitnessLevel'
import { factorState, healthspan, healthspanFromDays, type HealthspanDay } from './healthspan'
import { PROFILE, typicalDays } from './testDays'
import { estimateVo2max } from './vo2Estimate'

const END = '2026-10-25'
const AGE = 40
const refDays = (n: number, over: Partial<HealthspanDay> = {}): HealthspanDay[] =>
  Array.from({ length: n }, (_, i) => ({
    date: shiftDate(END, -i),
    vo2max: referenceVo2max(AGE, 'male'),
    restingHr: 60,
    steps: 10_000,
    sleepHours: 7.5,
    sri: 86.3,
    zone13Min: 150 / 7,
    zone45Min: 75 / 7,
    ...over,
  }))
const who = { age: AGE, sex: 'male' as const, heightCm: 180 }

describe('healthspan (Pulse Age)', () => {
  it('equals chronological age on the reference profile', () => {
    const r = healthspanFromDays(refDays(200), who, END)
    if (r.status !== 'ok') throw new Error(r.status)
    expect(r.deltaYears).toBeCloseTo(0, 6)
    expect(r.pulseAge).toBeCloseTo(AGE, 6)
    expect(r.paceOfAging).toBeCloseTo(1, 6)
    expect(r.provisional).toBe(false)
    expect(r.contributions.every((c) => c.state === 'on_track')).toBe(true)
  })

  it('is younger with better inputs and older with worse, within ±15 years', () => {
    const better = healthspanFromDays(
      refDays(200, { vo2max: 55, restingHr: 50, zone45Min: 30 }),
      who,
      END,
    )
    const worse = healthspanFromDays(
      refDays(200, { vo2max: 28, restingHr: 80, steps: 3000, sleepHours: 5.5 }),
      who,
      END,
    )
    if (better.status !== 'ok' || worse.status !== 'ok') throw new Error('expected scores')
    expect(better.pulseAge).toBeLessThan(AGE)
    expect(worse.pulseAge).toBeGreaterThan(AGE)
    expect(Math.abs(worse.deltaYears)).toBeLessThanOrEqual(15)
    expect(worse.contributions.find((c) => c.key === 'restingHr')!.state).toBe('underperforming')
  })

  it('needs VO2 max, and enough other inputs', () => {
    expect(healthspanFromDays(refDays(200, { vo2max: null }), who, END)).toEqual({
      status: 'needs-vo2max',
    })
    const sparse = refDays(30, {
      steps: null,
      sleepHours: null,
      sri: null,
      zone13Min: null,
      zone45Min: null,
    })
    expect(healthspanFromDays(sparse, who, END)).toEqual({
      status: 'insufficient-data',
      terms: 2,
      needed: 5,
    })
  })

  it('scores Protocol’s rows, carrying an older VO2 max and counting logged strength minutes', () => {
    const days = typicalDays(END, 60)
    expect(healthspan(days, END, PROFILE)).toMatchObject({ status: 'ok', vo2maxEstimated: true })

    const withVo2 = [{ ...days[0]!, date: shiftDate(END, -250), vo2_max: 46 }, ...days]
    const r = healthspan(withVo2, END, PROFILE)
    if (r.status !== 'ok') throw new Error(r.status)
    expect(r.vo2maxCarried).toBe(true)
    expect(r.vo2maxEstimated).toBe(false)
    expect(r.contributions.map((c) => c.key)).toEqual(
      expect.arrayContaining([
        'vo2max',
        'restingHr',
        'steps',
        'sleepHours',
        'sri',
        'zone13',
        'zone45',
      ]),
    )
    expect(r.contributions.find((c) => c.key === 'strength')).toBeUndefined()

    const lifts = Object.fromEntries(days.filter((_, i) => i % 3 === 0).map((d) => [d.date, 45]))
    const s = healthspan(withVo2, END, PROFILE, { strengthMinutesByDate: lifts })
    if (s.status !== 'ok') throw new Error(s.status)
    expect(s.contributions.find((c) => c.key === 'strength')!.value).toBeCloseTo(105, 0)
  })

  it('estimates VO2 max from the last 7 resting heart rates and age when none was measured', () => {
    // Resting HR 55 on the latest 7 days with one (a gap and older, higher days don't count).
    const days = typicalDays(END, 60, (i) =>
      i >= 52 ? { resting_hr: 55 } : i >= 50 ? { resting_hr: null } : { resting_hr: 80 },
    )
    const r = healthspan(days, END, PROFILE)
    if (r.status !== 'ok') throw new Error(r.status)
    expect(r).toMatchObject({ vo2maxCarried: false, vo2maxEstimated: true })
    // Age 36.6 on 25 Oct 2026: 15.3 × (208 − 0.7 × 36.57) ÷ 55 = 50.7.
    expect(r.contributions.find((c) => c.key === 'vo2max')!.value).toBe(
      estimateVo2max(55, ageOn(PROFILE.date_of_birth, END)),
    )
    expect(r.contributions.find((c) => c.key === 'vo2max')!.value).toBe(50.7)
  })

  it('prefers a measured VO2 max to the estimate, and needs one without resting HR or age', () => {
    const days = typicalDays(END, 60, (i) => (i === 59 ? { vo2_max: 44 } : {}))
    const r = healthspan(days, END, PROFILE)
    if (r.status !== 'ok') throw new Error(r.status)
    expect(r).toMatchObject({ vo2maxCarried: false, vo2maxEstimated: false })
    expect(r.contributions.find((c) => c.key === 'vo2max')!.value).toBe(44)

    const noRhr = typicalDays(END, 60, () => ({ resting_hr: null }))
    expect(healthspan(noRhr, END, PROFILE)).toEqual({ status: 'needs-vo2max' })
    // Resting HR older than the 6-month window doesn't count.
    const stale = [...typicalDays(shiftDate(END, -200), 10), ...noRhr]
    expect(healthspan(stale, END, PROFILE)).toEqual({ status: 'needs-vo2max' })
    // Without a date of birth nothing changes: it still needs VO2 max.
    expect(healthspan(typicalDays(END, 60), END, { ...PROFILE, date_of_birth: null })).toEqual({
      status: 'needs-vo2max',
    })
    // healthspanFromDays: a carried measurement beats the estimate.
    const est = healthspanFromDays(refDays(200, { vo2max: null }), who, END, null, 50)
    const both = healthspanFromDays(refDays(200, { vo2max: null }), who, END, 40, 50)
    expect(est).toMatchObject({ status: 'ok', vo2maxEstimated: true, vo2maxCarried: false })
    expect(both).toMatchObject({ status: 'ok', vo2maxEstimated: false, vo2maxCarried: true })
  })

  it('asks for the profile when sex or date of birth is missing', () => {
    const days = typicalDays(END, 30, (i) => (i === 0 ? { vo2_max: 44 } : {}))
    expect(healthspan(days, END, { ...PROFILE, sex: 'other' })).toEqual({
      status: 'needs-profile',
      missing: ['sex'],
    })
  })

  it('labels factors by the years they add', () => {
    expect([-1, 0, 0.29, 0.3].map(factorState)).toEqual([
      'outperforming',
      'on_track',
      'on_track',
      'underperforming',
    ])
  })
})
