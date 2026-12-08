import { describe, expect, it } from 'vitest'
import { addDays } from '../dates'
import {
  ageOn,
  checkInDue,
  checkInSlot,
  estimateMaintenance,
  goalAdjustment,
  goalTarget,
  macrosFor,
  maintenanceOf,
  restingEnergy,
  trendSeries,
  weeklyChange,
  weeklyCheckIn,
  type IntakeDay,
  type WeighIn,
} from './maintenance'

const man = { sex: 'male' as const, weightKg: 80, heightCm: 178, dateOfBirth: '1996-03-15', activity: 'moderate' as const }

describe('starting estimate', () => {
  it('age counts whole years, changing on the birthday', () => {
    expect(ageOn('1996-03-15', '2026-03-14')).toBe(29)
    expect(ageOn('1996-03-15', '2026-03-15')).toBe(30)
    expect(ageOn('1996-03-15', '2026-10-04')).toBe(30)
  })

  it('Mifflin-St Jeor × activity, rounded to 10 kcal', () => {
    // 10×80 + 6.25×178 − 5×30 + 5 = 800 + 1112.5 − 150 + 5 = 1767.5
    expect(restingEnergy(man, '2026-10-04')).toBe(1767.5)
    // 1767.5 × 1.55 = 2739.6 → 2740
    expect(estimateMaintenance(man, '2026-10-04')).toBe(2740)
  })

  it('women use −161', () => {
    const woman = { sex: 'female' as const, weightKg: 60, heightCm: 165, dateOfBirth: '1990-01-01', activity: 'sedentary' as const }
    // 600 + 1031.25 − 180 − 161 = 1290.25; × 1.2 = 1548.3 → 1550
    expect(restingEnergy(woman, '2026-10-04')).toBe(1290.25)
    expect(estimateMaintenance(woman, '2026-10-04')).toBe(1550)
  })
})

describe('macrosFor', () => {
  it('defaults: protein 1.8 g/kg, fat 25 % of kcal, carbs the rest', () => {
    // protein 144 g (576 kcal); fat 685 kcal / 9 = 76.1 → 76 g (684 kcal); carbs (2740 − 576 − 684) / 4 = 370
    expect(macrosFor(2740, 80)).toEqual({ protein_g: 144, fat_g: 76, carb_g: 370 })
  })

  it('an override fixes protein and fat; carbs still fill the target', () => {
    // (2500 − 4×180 − 9×70) / 4 = (2500 − 720 − 630) / 4 = 287.5 → 288
    expect(macrosFor(2500, 80, { protein_g: 180, fat_g: 70 })).toEqual({ protein_g: 180, fat_g: 70, carb_g: 288 })
  })

  it('without a weight, protein is 0 until one is known; carbs never go negative', () => {
    expect(macrosFor(2000, null).protein_g).toBe(0)
    expect(macrosFor(1000, 80, { protein_g: 200, fat_g: 60 }).carb_g).toBe(0)
  })
})

describe('trendSeries', () => {
  it('starts at the first weigh-in and moves 10 % toward each reading', () => {
    const s = trendSeries([{ date: '2026-10-01', kg: 80 }, { date: '2026-10-02', kg: 81 }], '2026-10-02')
    expect(s.map((p) => p.trend)).toEqual([80, 80.1])
  })

  it('carries the trend forward over missed days', () => {
    const s = trendSeries([{ date: '2026-10-01', kg: 80 }, { date: '2026-10-04', kg: 81 }], '2026-10-05')
    expect(s.map((p) => [p.date, p.weight, Number(p.trend.toFixed(2))])).toEqual([
      ['2026-10-01', 80, 80],
      ['2026-10-02', null, 80],
      ['2026-10-03', null, 80],
      ['2026-10-04', 81, 80.1],
      ['2026-10-05', null, 80.1],
    ])
  })

  it('is empty before any weigh-in; weekly change needs 8 days of trend', () => {
    expect(trendSeries([], '2026-10-04')).toEqual([])
    const s = trendSeries([{ date: '2026-10-01', kg: 80 }, { date: '2026-10-08', kg: 78 }], '2026-10-08')
    // trend 80 → 79.8 over the 7 days
    expect(weeklyChange(s)).toBeCloseTo(-0.2, 10)
    expect(weeklyChange(s.slice(0, 7))).toBeNull()
  })
})

describe('weeklyCheckIn', () => {
  // Check-in on Friday 23 Oct: window is 2 Oct … 22 Oct (21 days ending yesterday).
  const today = '2026-10-23'
  const start = '2026-10-02'
  const end = '2026-10-22'
  const day = (i: number) => addDays(start, i)

  /** Flat 80 kg for a month before the window, then 80 on window days 0–8 and 76 on the last day. */
  function weights(lastKg = 76): WeighIn[] {
    const out: WeighIn[] = []
    for (let i = -30; i < 0; i++) out.push({ date: day(i), kg: 80 })
    for (let i = 0; i < 9; i++) out.push({ date: day(i), kg: 80 })
    out.push({ date: end, kg: lastKg })
    return out
  }
  /** 18 complete days at `kcal`, and 3 incomplete days at 1000 that must be ignored. */
  function intake(kcal: number, complete = 18): IntakeDay[] {
    return Array.from({ length: 21 }, (_, i) => (i < complete ? { date: day(i), kcal, complete: true } : { date: day(i), kcal: 1000, complete: false }))
  }

  it('worked example: 2,500 kcal average, trend 80.0 → 79.6, from 2,740 proposes 2,690', () => {
    const r = weeklyCheckIn({ previous: 2740, intake: intake(2500), weighIns: weights(), today })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    // trend end = 80 + 0.1 × (76 − 80) = 79.6
    expect(r.inputs.trendStart).toBeCloseTo(80, 10)
    expect(r.inputs.trendEnd).toBeCloseTo(79.6, 10)
    expect(r.inputs).toMatchObject({ windowStart: start, windowEnd: end, completeDays: 18, weighIns: 10, avgIntake: 2500, trendDays: 21, previous: 2740 })
    // 2500 − (−0.4 × 7700) / 21 = 2500 + 146.67 = 2646.67
    expect(r.inputs.expenditure).toBeCloseTo(2646.667, 2)
    // 2740 + 0.5 × (2646.67 − 2740) = 2740 − 46.67 = 2693.3 → 2690
    expect(r.proposed).toBe(2690)
  })

  it('caps the weekly move at ±150 kcal', () => {
    // Flat trend, so expenditure = intake. Up: 0.5 × (3200 − 2740) = 230 → 150.
    expect(weeklyCheckIn({ previous: 2740, intake: intake(3200), weighIns: weights(80), today })).toMatchObject({ ok: true, proposed: 2890 })
    // Down: 0.5 × (2000 − 2740) = −370 → −150.
    expect(weeklyCheckIn({ previous: 2740, intake: intake(2000), weighIns: weights(80), today })).toMatchObject({ ok: true, proposed: 2590 })
  })

  it('runs with exactly 14 complete days and 10 weigh-ins; says what is missing below that', () => {
    expect(weeklyCheckIn({ previous: 2740, intake: intake(2700, 14), weighIns: weights(80), today }).ok).toBe(true)
    expect(weeklyCheckIn({ previous: 2740, intake: intake(2700, 13), weighIns: weights(80), today })).toEqual({
      ok: false, needFoodDays: 1, needWeighIns: 0, implausible: null,
    })
    const nine = weights(80).filter((w) => w.date !== end)
    expect(weeklyCheckIn({ previous: 2740, intake: intake(2700, 8), weighIns: nine, today })).toEqual({
      ok: false, needFoodDays: 6, needWeighIns: 1, implausible: null,
    })
  })

  it('ignores today and anything before the window', () => {
    const extra: IntakeDay[] = [{ date: today, kcal: 9000, complete: true }, { date: addDays(start, -1), kcal: 9000, complete: true }]
    const r = weeklyCheckIn({ previous: 2740, intake: [...intake(2500), ...extra], weighIns: weights(), today })
    expect(r.ok && r.inputs.avgIntake).toBe(2500)
  })

  it('refuses an implausible expenditure and reports it', () => {
    const r = weeklyCheckIn({ previous: 2740, intake: intake(1000), weighIns: weights(80), today })
    expect(r).toEqual({ ok: false, needFoodDays: 0, needWeighIns: 0, implausible: 1000 })
  })

  it('a first weigh-in inside the window spreads the change over the days it covers', () => {
    // Weigh-ins only from window day 4 (80) … day 20 (last day, 76): 17 days of trend.
    const w: WeighIn[] = [...Array.from({ length: 9 }, (_, i) => ({ date: day(4 + i), kg: 80 })), { date: end, kg: 76 }]
    const r = weeklyCheckIn({ previous: 2740, intake: intake(2500), weighIns: w, today })
    expect(r.ok && r.inputs.trendDays).toBe(17)
    // 2500 + 0.4 × 7700 / 17 = 2681.18 → 2740 + 0.5 × (−58.82) = 2710.6 → 2710
    expect(r.ok && r.proposed).toBe(2710)
  })
})

describe('check-in timing (Friday from 18:00)', () => {
  const at = (s: string) => new Date(s)

  it('the slot is the latest Friday whose 18:00 has passed', () => {
    expect(checkInSlot(at('2026-10-23T17:59'))).toBe('2026-10-16') // Friday, before 6 pm
    expect(checkInSlot(at('2026-10-23T18:00'))).toBe('2026-10-23')
    expect(checkInSlot(at('2026-10-24T09:00'))).toBe('2026-10-23') // Saturday
    expect(checkInSlot(at('2026-10-29T23:00'))).toBe('2026-10-23') // Thursday
  })

  it('is due once a slot has passed since the last check-in', () => {
    expect(checkInDue(at('2026-10-23T19:00'), '2026-10-16')).toBe(true)
    expect(checkInDue(at('2026-10-24T09:00'), '2026-10-16')).toBe(true) // still showing on Saturday
    expect(checkInDue(at('2026-10-23T19:00'), '2026-10-23')).toBe(false) // answered this evening
    expect(checkInDue(at('2026-10-30T12:00'), '2026-10-24')).toBe(false) // answered Saturday, next is Friday 6 pm
    expect(checkInDue(at('2026-10-30T18:30'), '2026-10-24')).toBe(true)
    expect(checkInDue(at('2026-10-30T18:30'), null)).toBe(true)
  })
})

describe('goals', () => {
  it('works out a cut from the weekly rate: 0.5 % of 80 kg is 0.4 kg, 440 kcal a day', () => {
    expect(goalAdjustment('cut', 0.5, 80)).toBeCloseTo(-440, 6)
    expect(goalTarget({ maintenance: 2500, goal: 'cut', ratePct: 0.5, weightKg: 80, floor: 1200 })).toBe(2060)
  })

  it('uses the default rate when none is set, and adds for a gain', () => {
    expect(goalTarget({ maintenance: 2500, goal: 'cut', ratePct: null, weightKg: 80, floor: 1200 })).toBe(2060)
    // 0.25 % of 80 kg = 0.2 kg a week = 220 kcal a day
    expect(goalTarget({ maintenance: 2500, goal: 'gain', ratePct: null, weightKg: 80, floor: 1200 })).toBe(2720)
  })

  it('keeps maintenance as the target to maintain, or without a weight', () => {
    expect(goalTarget({ maintenance: 2500, goal: 'maintain', ratePct: 1, weightKg: 80, floor: 1200 })).toBe(2500)
    expect(goalAdjustment('cut', 0.5, null)).toBe(0)
  })

  it('never cuts below the floor', () => {
    // 2000 − 880 = 1120, below resting energy of 1767.5 → 1770
    expect(goalTarget({ maintenance: 2000, goal: 'cut', ratePct: 1, weightKg: 80, floor: 1767.5 })).toBe(1770)
  })

  it('raises default protein to 2 g/kg on a cut, but not over an override', () => {
    expect(macrosFor(2060, 80, null, 'cut').protein_g).toBe(160)
    expect(macrosFor(2060, 80, { protein_g: 150, fat_g: 60 }, 'cut').protein_g).toBe(150)
  })

  it('reads maintenance from older targets that only had kcal', () => {
    expect(maintenanceOf({ kcal: 2400 })).toBe(2400)
    expect(maintenanceOf({ kcal: 2060, maintenance_kcal: 2500 })).toBe(2500)
  })
})
