import { describe, expect, it } from 'vitest'
import { shiftDate } from './days'
import { energyDay, energyWeek, weekCheckSentence, type EnergyWeekCheck } from './energy'
import { blankDay } from './testDays'
import type { HealthDayInput } from './types'

// Wednesday 28 Oct 2026; the week runs Thursday 22 to today.
const TODAY = '2026-10-28'
const meals = { breakfast: 500, lunch: 700, dinner: 600, snacks: 200 }

/** A full day: 2000 eaten, 2500 burned (600 active) → −500. */
const fullDay = (date: string, over: Partial<HealthDayInput> = {}) =>
  blankDay(date, {
    calories_in: 2000,
    calories_total: 2500,
    calories_active: 600,
    protein_g: 150,
    carb_g: 200,
    fat_g: 70,
    meals,
    ...over,
  })

/** Six full days before today, and today so far (800 eaten, 1500 burned). */
const week = (over: (i: number) => Partial<HealthDayInput> = () => ({})) => [
  ...Array.from({ length: 6 }, (_, i) => fullDay(shiftDate(TODAY, i - 6), over(i))),
  fullDay(TODAY, { calories_in: 800, calories_total: 1500, calories_active: 200 }),
]

/** A trend at `start` kg the day before the week and `end` kg yesterday. */
const trend = (start: number, end: number) => [
  { date: shiftDate(TODAY, -7), trend: start },
  { date: shiftDate(TODAY, -1), trend: end },
]

describe('energyDay', () => {
  it('splits burned into resting, workouts and the rest of active', () => {
    expect(energyDay(fullDay('2026-10-27'), '2026-10-27', 250, TODAY)).toEqual({
      date: '2026-10-27',
      partial: false,
      eaten: 2000,
      burned: 2500,
      balance: -500,
      burnedParts: { resting: 1900, workouts: 250, other: 350 },
      meals,
      macros: { protein: 150, carb: 200, fat: 70 },
    })
  })

  it('caps workouts at active and active at the total, and rounds to whole kcal', () => {
    expect(energyDay(fullDay(TODAY), TODAY, 900, TODAY).burnedParts).toEqual({ resting: 1900, workouts: 600, other: 0 })
    const odd = fullDay(TODAY, { calories_total: 1000.4, calories_active: 1200, calories_in: 1499.6 })
    expect(energyDay(odd, TODAY, 100, TODAY)).toMatchObject({
      eaten: 1500,
      burned: 1000,
      balance: 500,
      burnedParts: { resting: 0, workouts: 100, other: 900 },
    })
  })

  it('keeps burned without parts when only the total came, and nulls without data', () => {
    const totalOnly = energyDay(fullDay(TODAY, { calories_active: null }), TODAY, 0, TODAY)
    expect(totalOnly).toMatchObject({ burned: 2500, burnedParts: null, balance: -500 })
    const notEaten = energyDay(fullDay(TODAY, { calories_in: null }), TODAY, 0, TODAY)
    expect(notEaten).toMatchObject({ eaten: null, balance: null, macros: null, burned: 2500 })
    expect(energyDay(null, '2026-10-20', 0, TODAY)).toEqual({
      date: '2026-10-20',
      partial: false,
      eaten: null,
      burned: null,
      balance: null,
      burnedParts: null,
      meals: null,
      macros: null,
    })
  })

  it('marks today partial', () => {
    expect(energyDay(fullDay(TODAY), TODAY, 0, TODAY).partial).toBe(true)
    expect(energyDay(undefined, TODAY, 0, TODAY).partial).toBe(true)
  })
})

describe('energyWeek', () => {
  it('gives the 7 days ending on the date, blanks included, and their mean balance', () => {
    const rows = week().filter((d) => d.date !== '2026-10-24')
    const w = energyWeek(rows, TODAY, { '2026-10-23': 300 }, trend(80, 79.66), TODAY)
    expect(w.days.map((d) => d.date)).toEqual([
      '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25', '2026-10-26', '2026-10-27', TODAY,
    ])
    expect(w.days[2]!.burned).toBeNull()
    expect(w.days[1]!.burnedParts!.workouts).toBe(300)
    expect(w.days.map((d) => d.partial)).toEqual([false, false, false, false, false, false, true])
    // Five days at −500 and today at −700, over the six with a balance.
    expect(w.avgBalance).toBe(Math.round((-2500 - 700) / 6))
    expect(energyWeek([], TODAY, {}, [], TODAY)).toMatchObject({ avgBalance: null, check: null })
  })

  it('agrees when the balance and the trend are within 0.2 kg', () => {
    // Six days × −500 = −3000 kcal → −0.39 kg; the trend moved −0.34 kg.
    const { check } = energyWeek(week(), TODAY, {}, trend(80, 79.66), TODAY)
    expect(check).toEqual({ days: 6, impliedKg: -0.39, trendKg: -0.34, verdict: 'agree', gapKcalPerDay: 50 })
    expect(weekCheckSentence(check)).toBe(
      'Fitbit’s numbers add up to −0.39 kg this week. Your weight trend moved −0.34 kg, so they agree.',
    )
  })

  it('says the burn runs high when Fitbit implies more loss than the trend shows', () => {
    // 0.29 kg apart over 6 days: 0.29 × 7700 ÷ 6 = 372 → 350 kcal a day.
    const { check } = energyWeek(week(), TODAY, {}, trend(80, 79.9), TODAY)
    expect(check).toMatchObject({ impliedKg: -0.39, trendKg: -0.1, verdict: 'burned-high', gapKcalPerDay: 350 })
    expect(weekCheckSentence(check)).toBe(
      'Fitbit’s numbers add up to −0.39 kg this week, but your weight trend moved −0.10 kg. Its burn estimate looks about 350 kcal a day high.',
    )
  })

  it('says the burn runs low when the trend fell more than Fitbit implies', () => {
    // 0.31 kg apart: 0.31 × 7700 ÷ 6 = 398 → 400 kcal a day.
    const { check } = energyWeek(week(), TODAY, {}, trend(80, 79.3), TODAY)
    expect(check).toMatchObject({ trendKg: -0.7, verdict: 'burned-low', gapKcalPerDay: 400 })
    expect(weekCheckSentence(check)).toBe(
      'Fitbit’s numbers add up to −0.39 kg this week, but your weight trend moved −0.70 kg. Its burn estimate looks about 400 kcal a day low.',
    )
  })

  it('leaves out today and days under 1000 kcal eaten, and needs 5 days', () => {
    // Day 0 logged 900: five days left, spanning 23–27 Oct (trend from the 22nd).
    const five = energyWeek(week((i) => (i === 0 ? { calories_in: 900 } : {})), TODAY, {}, [
      { date: '2026-10-22', trend: 80 },
      { date: '2026-10-27', trend: 79.7 },
    ], TODAY)
    expect(five.check).toMatchObject({ days: 5, impliedKg: -0.32, trendKg: -0.3, verdict: 'agree' })
    // Two short logs: four days, too few. Today, even with a full log, never counts.
    const four = week((i) => (i < 2 ? { calories_in: 900 } : {}))
    four[6] = fullDay(TODAY)
    expect(energyWeek(four, TODAY, {}, trend(80, 79.7), TODAY).check).toBeNull()
    // A day without burned data doesn't count either.
    const noBurn = week((i) => (i < 2 ? { calories_total: null } : {}))
    expect(energyWeek(noBurn, TODAY, {}, trend(80, 79.7), TODAY).check).toBeNull()
  })

  it('reads the trend on or before each end, and needs it to cover the start', () => {
    const sparse = [
      { date: '2026-10-19', trend: 80 },
      { date: '2026-10-25', trend: 79.8 },
      { date: TODAY, trend: 70 },
    ]
    expect(energyWeek(week(), TODAY, {}, sparse, TODAY).check).toMatchObject({ trendKg: -0.2 })
    const late = [{ date: '2026-10-22', trend: 80 }, { date: '2026-10-27', trend: 79.7 }]
    expect(energyWeek(week(), TODAY, {}, late, TODAY).check).toBeNull()
  })
})

describe('weekCheckSentence', () => {
  const check = (over: Partial<EnergyWeekCheck>): EnergyWeekCheck => ({
    days: 6,
    impliedKg: -0.35,
    trendKg: -0.3,
    verdict: 'agree',
    gapKcalPerDay: 50,
    ...over,
  })

  it('reads the check in one sentence, signed with a real minus', () => {
    expect(weekCheckSentence(check({}))).toBe(
      'Fitbit’s numbers add up to −0.35 kg this week. Your weight trend moved −0.30 kg, so they agree.',
    )
    expect(weekCheckSentence(check({ impliedKg: -0.6, trendKg: -0.2, verdict: 'burned-high', gapKcalPerDay: 250 }))).toBe(
      'Fitbit’s numbers add up to −0.60 kg this week, but your weight trend moved −0.20 kg. Its burn estimate looks about 250 kcal a day high.',
    )
    expect(weekCheckSentence(check({ impliedKg: 0.1, trendKg: 0, verdict: 'agree' }))).toBe(
      'Fitbit’s numbers add up to +0.10 kg this week. Your weight trend moved 0.00 kg, so they agree.',
    )
    expect(weekCheckSentence(null)).toBeNull()
  })
})
