import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../../db/db'
import { setCurrentUserId } from '../../db/repo'
import { toLocalDate } from '../../domain/dates'
import {
  answerCheckIn,
  BodyError,
  completeOnboarding,
  currentTarget,
  currentTrendWeight,
  getProfile,
  loadMeasurements,
  measurementId,
  saveMeasurements,
  isOnboarded,
  setGoal,
  setMacroOverride,
  setManualCalorieTarget,
  setTargetMode,
  setRestDay,
  setWeight,
} from './ops'

const facts = { sex: 'male' as const, weightKg: 80, heightCm: 178, dateOfBirth: '1996-03-15', activity: 'moderate' as const }
const live = async () => (await db.target.toArray()).filter((t) => t.deleted_at === null)

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  setCurrentUserId('user-1')
})

async function onboard() {
  await completeOnboarding({ facts, kcal: 2740, macros: { protein_g: 144, carb_g: 370, fat_g: 76 }, override: null })
}

describe('onboarding', () => {
  it('saves the profile, today’s weigh-in and a formula target', async () => {
    await onboard()
    const p = await getProfile()
    expect(isOnboarded(p)).toBe(true)
    expect(p).toMatchObject({ sex: 'male', height_cm: 178, activity_level: 'moderate', target_mode: 'adaptive', last_check_in: toLocalDate() })
    expect(await currentTrendWeight()).toBe(80)
    expect(await currentTarget()).toMatchObject({ kcal: 2740, protein_g: 144, carb_g: 370, fat_g: 76, source: 'formula', effective_date: toLocalDate() })
    // Profile, day_log and target all queued for sync.
    expect(new Set((await db.outbox.toArray()).map((o) => o.table))).toEqual(new Set(['profile', 'day_log', 'target']))
  })
})

describe('weigh-ins', () => {
  it('one per day on the day_log row; it can be corrected or removed, and keeps food_complete', async () => {
    await db.day_log.clear()
    await setWeight('2026-10-01', 80.04)
    await setWeight('2026-10-01', 79.6)
    const rows = await db.day_log.toArray()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ date: '2026-10-01', weight_kg: 79.6, food_complete: false })
    await setWeight('2026-10-01', null)
    expect((await db.day_log.toArray())[0]!.weight_kg).toBeNull()
  })

  it('rejects implausible weights', async () => {
    await expect(setWeight('2026-10-01', 8)).rejects.toBeInstanceOf(BodyError)
  })
})

describe('rest days', () => {
  // Mon 2026-10-19 to Sun 2026-10-25; today in tests is the real date, so use past weeks.
  it('marks and unmarks a day, keeping the weigh-in on the same row', async () => {
    await db.day_log.clear()
    await setWeight('2026-10-01', 80)
    await setRestDay('2026-10-01', true)
    expect(await db.day_log.toArray()).toMatchObject([{ date: '2026-10-01', weight_kg: 80, rest_day: true }])
    await setRestDay('2026-10-01', false)
    expect((await db.day_log.toArray())[0]!.rest_day).toBe(false)
  })

  it('allows two rest days a Monday-to-Sunday week and refuses a third', async () => {
    await db.day_log.clear()
    await setRestDay('2026-10-05', true)
    await setRestDay('2026-10-07', true)
    await expect(setRestDay('2026-10-09', true)).rejects.toBeInstanceOf(BodyError)
    await setRestDay('2026-10-07', true) // already rest: not counted against itself
    await setRestDay('2026-10-12', true) // next week
    await setRestDay('2026-10-07', false)
    await setRestDay('2026-10-09', true)
    expect((await db.day_log.toArray()).filter((d) => d.rest_day)).toHaveLength(3)
  })

  it('ignores deleted rows and rows from before the field existed', async () => {
    await db.day_log.clear()
    const row = { user_id: 'user-1', created_at: '', updated_at: '', synced_at: null, weight_kg: null, food_complete: false }
    await db.day_log.bulkAdd([
      { ...row, id: 'a', date: '2026-10-05', rest_day: true, deleted_at: '2026-10-06T00:00:00Z' },
      { ...row, id: 'b', date: '2026-10-06', deleted_at: null } as never,
    ])
    await setRestDay('2026-10-07', true)
    await setRestDay('2026-10-08', true)
    expect((await db.day_log.toArray()).filter((d) => d.rest_day && !d.deleted_at)).toHaveLength(2)
  })

  it('does not count a rest day you then trained on against the cap', async () => {
    await setRestDay('2026-10-05', true)
    await setRestDay('2026-10-06', true)
    const base = { user_id: 'user-1', created_at: '', updated_at: '', synced_at: null, deleted_at: null, routine_id: null, note: null }
    await db.workout_session.bulkAdd([
      { ...base, id: 's1', started_at: new Date(2026, 9, 5, 18).toISOString(), finished_at: new Date(2026, 9, 5, 19).toISOString() },
      // Unfinished: still counts as rest.
      { ...base, id: 's2', started_at: new Date(2026, 9, 6, 18).toISOString(), finished_at: null },
    ])
    await setRestDay('2026-10-07', true)
    await expect(setRestDay('2026-10-08', true)).rejects.toBeInstanceOf(BodyError)
  })

  it('does not rest a day that has not started', async () => {
    await expect(setRestDay('2999-01-01', true)).rejects.toBeInstanceOf(BodyError)
  })
})

describe('targets', () => {
  it('a manual target switches to manual mode; macros come from trend weight', async () => {
    await onboard()
    await setManualCalorieTarget(2500)
    expect((await getProfile())!.target_mode).toBe('manual')
    // protein 1.8 × 80 = 144; fat 625/9 = 69.4 → 69; carbs (2500 − 576 − 621) / 4 = 325.75 → 326
    expect(await currentTarget()).toMatchObject({ kcal: 2500, protein_g: 144, fat_g: 69, carb_g: 326, source: 'manual' })
    // Same day: replaced, not duplicated.
    expect(await live()).toHaveLength(1)
  })

  it('switching back to automatic makes a check-in due at once', async () => {
    await onboard()
    await setTargetMode('manual')
    await setTargetMode('adaptive')
    expect(await getProfile()).toMatchObject({ target_mode: 'adaptive', last_check_in: null })
  })

  it('a macro override re-derives today’s macros, carbs filling the rest', async () => {
    await onboard()
    await setMacroOverride({ protein_g: 180, fat_g: 70 })
    // (2740 − 720 − 630) / 4 = 347.5 → 348
    expect(await currentTarget()).toMatchObject({ kcal: 2740, protein_g: 180, fat_g: 70, carb_g: 348, source: 'formula' })
    await setMacroOverride(null)
    expect(await currentTarget()).toMatchObject({ protein_g: 144, fat_g: 76, carb_g: 370 })
  })

  it('a change on a later day adds a row, so history keeps the old target', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-10-01T09:00'))
      await onboard()
      vi.setSystemTime(new Date('2026-10-09T19:00'))
      await answerCheckIn({ proposed: 2690, inputs: { expenditure: 2646.7 } as never })
      const rows = (await live()).sort((a, b) => a.effective_date.localeCompare(b.effective_date))
      expect(rows.map((r) => [r.effective_date, r.kcal, r.source])).toEqual([
        ['2026-10-01', 2740, 'formula'],
        ['2026-10-09', 2690, 'adaptive'],
      ])
      expect(rows[1]!.inputs).toMatchObject({ expenditure: 2646.7, proposed: 2690 })
      expect((await getProfile())!.last_check_in).toBe('2026-10-09')
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeping the current target changes nothing but the check-in date', async () => {
    await onboard()
    await setTargetMode('adaptive')
    await answerCheckIn(null)
    expect(await live()).toHaveLength(1)
    expect((await getProfile())!.last_check_in).toBe(toLocalDate())
  })
})

describe('goals', () => {
  // 0.5 % of 80 kg a week = 0.4 kg × 7700 / 7 = 440 kcal a day
  it('onboarding on a cut sets maintenance less the deficit, with 2 g/kg protein', async () => {
    await completeOnboarding({ facts, kcal: 2740, macros: { protein_g: 144, carb_g: 370, fat_g: 76 }, override: null, goal: 'cut', ratePct: 0.5 })
    expect(await getProfile()).toMatchObject({ goal: 'cut', goal_rate_pct: 0.5 })
    expect(await currentTarget()).toMatchObject({ kcal: 2300, maintenance_kcal: 2740, protein_g: 160, source: 'formula' })
  })

  it('switching goal moves today’s target from the same maintenance', async () => {
    await onboard()
    expect(await currentTarget()).toMatchObject({ kcal: 2740, maintenance_kcal: 2740 })
    await setGoal('cut', 0.5)
    expect(await currentTarget()).toMatchObject({ kcal: 2300, maintenance_kcal: 2740, source: 'formula' })
    await setGoal('gain', 0.25)
    expect(await currentTarget()).toMatchObject({ kcal: 2960, maintenance_kcal: 2740 })
    await setGoal('maintain', null)
    expect(await currentTarget()).toMatchObject({ kcal: 2740, maintenance_kcal: 2740, protein_g: 144 })
    expect(await live()).toHaveLength(1)
  })

  it('a check-in on a cut moves maintenance, and the target follows', async () => {
    await onboard()
    await setGoal('cut', 0.5)
    await answerCheckIn({ proposed: 2690, inputs: { expenditure: 2646.7 } as never })
    expect(await currentTarget()).toMatchObject({ kcal: 2250, maintenance_kcal: 2690, source: 'adaptive' })
  })

  it('never cuts below resting energy', async () => {
    // Male, 80 kg, 178 cm, 30 on 2026-10-06: 800 + 1112.5 − 150 + 5 = 1767.5 → 1770.
    // The whole test runs on that date, so age and target dates don't drift with the real clock.
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date('2026-10-06T09:00'))
      await onboard()
      await setManualCalorieTarget(2000)
      await setTargetMode('adaptive')
      await setMacroOverride(null)
      await answerCheckIn({ proposed: 2000, inputs: {} as never })
      await setGoal('cut', 1)
      expect(await currentTarget()).toMatchObject({ kcal: 1770, maintenance_kcal: 2000 })
    } finally {
      vi.useRealTimers()
    }
  })

  it('with a manual target the goal changes only the macros', async () => {
    await onboard()
    // To maintain, the number typed is the maintenance.
    await setManualCalorieTarget(2400)
    expect(await currentTarget()).toMatchObject({ kcal: 2400, maintenance_kcal: 2400 })
    await setGoal('cut', 0.5)
    expect(await currentTarget()).toMatchObject({ kcal: 2400, maintenance_kcal: 2400, protein_g: 160, source: 'manual' })
    // On a cut, the number typed is what you eat; maintenance carries on.
    await setManualCalorieTarget(2100)
    expect(await currentTarget()).toMatchObject({ kcal: 2100, maintenance_kcal: 2400 })
  })
})

describe('measurements', () => {
  it('saves only the sites given, removes with null, and says what they held for Undo', async () => {
    expect(await saveMeasurements('2026-10-20', { waist: 84.04, chest: 102 })).toEqual({ waist: null, chest: null })
    expect((await loadMeasurements()).map((m) => [m.site, m.cm]).sort()).toEqual([['chest', 102], ['waist', 84]])

    // Same value is no change; a new one returns the old for Undo; null removes.
    expect(await saveMeasurements('2026-10-20', { waist: 84, chest: 101.5 })).toEqual({ chest: 102 })
    expect(await saveMeasurements('2026-10-20', { waist: null })).toEqual({ waist: 84 })
    expect((await loadMeasurements()).map((m) => m.site)).toEqual(['chest'])

    // Undo puts the old value back on the same row.
    await saveMeasurements('2026-10-20', { waist: 84 })
    expect((await db.body_measurement.get(measurementId('2026-10-20', 'waist')))?.deleted_at).toBeNull()
    expect(await db.body_measurement.count()).toBe(2)
  })

  it('refuses a reading out of range', async () => {
    await expect(saveMeasurements('2026-10-20', { waist: 4 })).rejects.toBeInstanceOf(BodyError)
    expect(await db.body_measurement.count()).toBe(0)
  })
})
