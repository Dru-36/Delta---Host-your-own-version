import { describe, expect, it } from 'vitest'
import { shiftDate } from './days'
import { healthspan } from './healthspan'
import {
  mondayOfDate,
  paceOfAging,
  pulseAgeAt,
  weeklyPulseAge,
  type PulseAgeWeek,
} from './pulseAgeWeeks'
import { PROFILE, typicalDays } from './testDays'

// Sunday 25 Oct 2026; the next week runs Monday 26 Oct to Sunday 1 Nov.
const SUN = '2026-10-25'
const WED = '2026-10-28'

/** `n` typical days ending on `end`, with one VO₂ max reading on the oldest day. */
const withVo2 = (end: string, n: number) => typicalDays(end, n, (i) => (i === 0 ? { vo2_max: 46 } : {}))

describe('mondayOfDate', () => {
  it('gives the Monday on or before a date', () => {
    expect(mondayOfDate('2026-10-26')).toBe('2026-10-26')
    expect(mondayOfDate(SUN)).toBe('2026-10-19')
    expect(mondayOfDate(WED)).toBe('2026-10-26')
  })
})

describe('weeklyPulseAge', () => {
  const days = withVo2(WED, 200)

  it('takes each full week on its Sunday and the running week on today', () => {
    const weeks = weeklyPulseAge(days, WED, WED, PROFILE, {}, 3)
    expect(weeks.map((w) => [w.monday, w.sunday, w.asOf, w.partial])).toEqual([
      ['2026-10-05', '2026-10-11', '2026-10-11', false],
      ['2026-10-12', '2026-10-18', '2026-10-18', false],
      ['2026-10-19', '2026-10-25', '2026-10-25', false],
      ['2026-10-26', '2026-11-01', WED, true],
    ])
    expect(weeks.every((w) => w.status === 'ok')).toBe(true)
  })

  it('uses only the rows up to each week’s Sunday', () => {
    const later = [...days, ...typicalDays(shiftDate(WED, 7), 7, () => ({ steps: 500, resting_hr: 90 }))]
    const a = weeklyPulseAge(days, SUN, WED, PROFILE, {}, 2)
    const b = weeklyPulseAge(later, SUN, shiftDate(WED, 7), PROFILE, {}, 2)
    expect(b.map((w) => w.pulseAge)).toEqual(a.map((w) => w.pulseAge))
    const direct = healthspan(days.filter((d) => d.date <= SUN), SUN, PROFILE)
    if (direct.status !== 'ok') throw new Error(direct.status)
    expect(a.at(-1)!.pulseAge).toBe(direct.pulseAge)
  })

  it('leaves out a week that has not started and keeps each week’s status', () => {
    // VO₂ max only arrives on Wednesday 14 Oct; before that the weeks need one…
    const late = typicalDays(SUN, 120, (_, date) =>
      date === '2026-10-14' ? { vo2_max: 46 } : { resting_hr: null },
    )
    const weeks = weeklyPulseAge(late, '2026-11-09', SUN, PROFILE, {}, 5)
    expect(weeks.map((w) => [w.monday, w.status])).toEqual([
      ['2026-10-05', 'needs-vo2max'],
      ['2026-10-12', 'ok'],
      ['2026-10-19', 'ok'],
    ])
    // …or, with resting heart rates to go on, are estimated until it does.
    const withRhr = typicalDays(SUN, 120, (_, date) => (date === '2026-10-14' ? { vo2_max: 46 } : {}))
    const est = weeklyPulseAge(withRhr, '2026-11-09', SUN, PROFILE, {}, 5)
    expect(est.map((w) => [w.monday, w.status, w.vo2maxEstimated])).toEqual([
      ['2026-10-05', 'ok', true],
      ['2026-10-12', 'ok', false],
      ['2026-10-19', 'ok', false],
    ])
    const noSex = weeklyPulseAge(late, SUN, SUN, { ...PROFILE, sex: null }, {}, 0)
    expect(noSex.map((w) => w.status)).toEqual(['needs-profile'])
    const sparse = typicalDays(SUN, 40, (i) => ({
      vo2_max: i === 0 ? 46 : null,
      steps: null,
      sleep_minutes_asleep: null,
      sleep_start: null,
      sleep_end: null,
      zone_moderate_min: null,
      zone_vigorous_min: null,
      zone_peak_min: null,
    }))
    expect(weeklyPulseAge(sparse, SUN, SUN, PROFILE, {}, 0)[0]!.status).toBe('insufficient')
  })
})

/** A week whose Pulse Age is taken on `asOf`. */
const week = (asOf: string, pulseAge: number | null): PulseAgeWeek => ({
  monday: shiftDate(asOf, -6),
  sunday: asOf,
  partial: false,
  asOf,
  status: pulseAge == null ? 'needs-vo2max' : 'ok',
  result: { status: 'needs-vo2max' },
  pulseAge,
  vo2maxEstimated: false,
  contributions: [],
  dataDays: 60,
  calibrating: false,
})
const sundays = (n: number, end = SUN) => Array.from({ length: n }, (_, i) => shiftDate(end, -7 * (n - 1 - i)))
/** Calendar years per week. */
const WEEK_YEARS = 7 / 365.2425

describe('paceOfAging', () => {
  it('is 1.0× when Pulse Age rises with the calendar', () => {
    const p = paceOfAging(sundays(6).map((d, i) => week(d, 40 + i * WEEK_YEARS)))!
    expect(p.pace).toBeCloseTo(1, 9)
    expect(p.points).toBe(6)
    expect(p.spanDays).toBe(35)
  })

  it('fits a least-squares slope (hand-computed)', () => {
    // x = 0..5 weeks, x̄ = 2.5, Σ(x − x̄)² = 17.5; y − ȳ = −.02, 0, −.01, .01, 0, .02 → Σ = 0.11.
    // Slope 0.11 / 17.5 years per week × 365.2425 / 7 = 0.32797 years per year.
    const ys = [40, 40.02, 40.01, 40.03, 40.02, 40.04]
    const p = paceOfAging(sundays(6).map((d, i) => week(d, ys[i]!)))!
    expect(p.pace).toBeCloseTo((0.11 / 17.5) * (365.2425 / 7), 9)
    expect(p.pace).toBeCloseTo(0.328, 3)
  })

  it('goes negative when Pulse Age falls, and clamps only the display', () => {
    const falling = paceOfAging(sundays(6).map((d, i) => week(d, 40 - 0.01 * i)))!
    expect(falling.pace).toBeCloseTo(-0.01 * (365.2425 / 7), 9) // −0.52
    expect(falling.display).toBe(falling.pace)
    const steep = paceOfAging(sundays(6).map((d, i) => week(d, 40 - 0.1 * i)))!
    expect(steep.pace).toBeCloseTo(-5.218, 3)
    expect(steep.display).toBe(-1)
    const fast = paceOfAging(sundays(3).map((d, i) => week(d, 40 + 0.1 * i)).concat(week(shiftDate(SUN, 14), 40.4)))!
    expect(fast.display).toBe(3)
  })

  it('skips weeks without a Pulse Age and uses only the last six weeks', () => {
    const ys = [10, 90, 40, null, 40.01, null, 40.02, 40.03]
    const p = paceOfAging(sundays(8).map((d, i) => week(d, ys[i]!)))!
    expect(p.points).toBe(4)
    // Weeks 2, 4, 6, 7 (x̄ = 4.75): Σ(x − x̄)² = 14.75, Σ(x − x̄)(y − ȳ) = 0.085 → 0.085/14.75 per week.
    expect(p.pace).toBeCloseTo((0.085 / 14.75) * (365.2425 / 7), 9)
  })

  it('is null with fewer than 3 values or under 4 weeks between them', () => {
    expect(paceOfAging(sundays(6).map((d, i) => week(d, i < 4 ? null : 40)))).toBeNull()
    expect(paceOfAging(sundays(3).map((d) => week(d, 40)))).toBeNull() // 14 days
    expect(paceOfAging(sundays(4).map((d) => week(d, 40)))).toBeNull() // 21 days
    expect(paceOfAging(sundays(5).map((d) => week(d, 40)))!.pace).toBeCloseTo(0, 9) // 28 days
    expect(paceOfAging([])).toBeNull()
  })
})

describe('pulseAgeAt', () => {
  it('calibrates until 30 days of rows are in the window', () => {
    expect(pulseAgeAt(withVo2(SUN, 20), SUN, PROFILE)).toMatchObject({ status: 'ok', dataDays: 20, calibrating: true })
    expect(pulseAgeAt(withVo2(SUN, 29), SUN, PROFILE).calibrating).toBe(true)
    expect(pulseAgeAt(withVo2(SUN, 30), SUN, PROFILE)).toMatchObject({ dataDays: 30, calibrating: false })
    // Rows older than the 6-month window don't count.
    const old = [...withVo2(shiftDate(SUN, -200), 40), ...withVo2(SUN, 10)]
    expect(pulseAgeAt(old, SUN, PROFILE)).toMatchObject({ dataDays: 10, calibrating: true })
  })

  it('sorts what moves it by the size of its effect', () => {
    const r = pulseAgeAt(withVo2(SUN, 60), SUN, PROFILE)
    const sizes = r.contributions.map((c) => Math.abs(c.years))
    expect(sizes.length).toBeGreaterThan(4)
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a))
  })

  it('estimates VO₂ max from resting heart rate and age when none was measured', () => {
    const r = pulseAgeAt(typicalDays(SUN, 60), SUN, PROFILE)
    expect(r).toMatchObject({ status: 'ok', vo2maxEstimated: true })
    expect(r.pulseAge).not.toBeNull()
    expect(r.contributions.map((c) => c.key)).toContain('vo2max')
    expect(pulseAgeAt(withVo2(SUN, 60), SUN, PROFILE).vo2maxEstimated).toBe(false)
  })

  it('still scores the other signals while VO₂ max is missing', () => {
    // No resting heart rate, so nothing to estimate VO₂ max from.
    const r = pulseAgeAt(typicalDays(SUN, 60, () => ({ resting_hr: null })), SUN, PROFILE)
    expect(r.status).toBe('needs-vo2max')
    expect(r.pulseAge).toBeNull()
    expect(r.vo2maxEstimated).toBe(false)
    const keys = r.contributions.map((c) => c.key)
    expect(keys).toEqual(expect.arrayContaining(['steps', 'sleepHours', 'sri']))
    expect(keys).not.toContain('vo2max')
    // Without sex or date of birth there is no age to score against.
    expect(pulseAgeAt(typicalDays(SUN, 60), SUN, { ...PROFILE, date_of_birth: null }).contributions).toEqual([])
  })
})
