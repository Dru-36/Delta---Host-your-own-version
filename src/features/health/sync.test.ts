import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import type { FitbitWorkoutData, HealthDayData } from '../../../worker/healthMap'
import { db } from '../../db/db'
import { repo, setCurrentUserId } from '../../db/repo'
import {
  chunkRange,
  fitbitWorkoutId,
  HEALTH_REFILL,
  HEALTH_STATUS_KEY,
  healthDayId,
  missingRange,
  saveFitbitWorkouts,
  saveHealthDays,
  syncHealthDays,
  type FitbitWorkoutFields,
  type HealthDayFields,
} from './sync'

const blank: Omit<HealthDayData, 'date'> = {
  sleep_start: null,
  sleep_end: null,
  sleep_minutes_asleep: null,
  sleep_minutes_awake: null,
  sleep_minutes_in_period: null,
  sleep_deep_minutes: null,
  sleep_light_minutes: null,
  sleep_rem_minutes: null,
  sleep_awake_minutes: null,
  sleep_efficiency_pct: null,
  hrv_ms: null,
  hrv_deep_ms: null,
  resting_hr: null,
  breathing_rate: null,
  spo2_pct: null,
  skin_temp_c: null,
  skin_temp_baseline_c: null,
  skin_temp_sd_c: null,
  zone_light_min: null,
  zone_moderate_min: null,
  zone_vigorous_min: null,
  zone_peak_min: null,
  steps: null,
  active_zone_minutes: null,
  vo2_max: null,
  sleep_timeline: null,
  calories_total: null,
  calories_active: null,
  calories_in: null,
  protein_g: null,
  carb_g: null,
  fat_g: null,
  meals: null,
  scale_weight_kg: null,
  body_fat_pct: null,
}
const day = (date: string, fields: Partial<HealthDayData> = {}): HealthDayData => ({ date, ...blank, ...fields })

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  setCurrentUserId('user-1')
})

it('the Worker’s day objects carry exactly the health_day data columns', () => {
  expectTypeOf<HealthDayData>().toEqualTypeOf<HealthDayFields>()
})

it('the Worker’s workouts carry the fitbit_workout data columns (display_name is the row’s name)', () => {
  expectTypeOf<Omit<FitbitWorkoutData, 'name' | 'display_name'>>().toEqualTypeOf<Omit<FitbitWorkoutFields, 'name'>>()
  expectTypeOf<FitbitWorkoutData['display_name']>().toEqualTypeOf<FitbitWorkoutFields['name']>()
})

describe('missingRange', () => {
  const today = '2026-03-10'

  it('reaches 30 days back on the first run, through today', () => {
    expect(missingRange(null, today)).toEqual({ from: '2026-02-09', to: '2026-03-11' })
  })

  it('always refetches the last 3 days, since Fitbit data arrives late', () => {
    expect(missingRange('2026-03-10', today)).toEqual({ from: '2026-03-08', to: '2026-03-11' })
    expect(missingRange('2026-03-09', today)).toEqual({ from: '2026-03-08', to: '2026-03-11' })
  })

  it('fills a gap after the newest stored date', () => {
    expect(missingRange('2026-03-01', today)).toEqual({ from: '2026-03-02', to: '2026-03-11' })
  })

  it('never asks for more than 30 days', () => {
    expect(missingRange('2025-12-01', today)).toEqual({ from: '2026-02-09', to: '2026-03-11' })
  })

  it('works across a month end', () => {
    expect(missingRange('2026-02-27', '2026-03-01')).toEqual({ from: '2026-02-27', to: '2026-03-02' })
  })
})

describe('chunkRange', () => {
  it('cuts a range into 10-day pieces, oldest first, the last one short', () => {
    expect(chunkRange('2026-02-09', '2026-03-11')).toEqual([
      { from: '2026-02-09', to: '2026-02-19' },
      { from: '2026-02-19', to: '2026-03-01' },
      { from: '2026-03-01', to: '2026-03-11' },
    ])
    expect(chunkRange('2026-03-08', '2026-03-11')).toEqual([{ from: '2026-03-08', to: '2026-03-11' }])
    expect(chunkRange('2026-03-11', '2026-03-11')).toEqual([])
  })
})

describe('saveHealthDays', () => {
  it('inserts one row per date with a stable id, queued for sync', async () => {
    await saveHealthDays([day('2026-03-09', { hrv_ms: 40.5, resting_hr: 58 }), day('2026-03-10', { steps: 1200 })], '2026-03-10T08:00:00Z')
    const row = await db.health_day.get(healthDayId('2026-03-09'))
    expect(row).toMatchObject({ date: '2026-03-09', hrv_ms: 40.5, resting_hr: 58, steps: null, source: 'google_health', fetched_at: '2026-03-10T08:00:00Z', user_id: 'user-1' })
    expect(healthDayId('2026-03-09')).toBe(healthDayId('2026-03-09'))
    expect((await db.outbox.toArray()).map((o) => o.table)).toEqual(['health_day', 'health_day'])
  })

  it('updates late-arriving data, never erases with null, and skips unchanged rows', async () => {
    await saveHealthDays([day('2026-03-10', { steps: 1200, hrv_ms: 41 })], '2026-03-10T08:00:00Z')
    await db.outbox.clear()

    expect(await saveHealthDays([day('2026-03-10', { steps: 1200, hrv_ms: 41 })], '2026-03-10T09:00:00Z')).toBe(0)
    expect(await db.outbox.count()).toBe(0)

    expect(await saveHealthDays([day('2026-03-10', { steps: 6400, hrv_ms: null, resting_hr: 57 })], '2026-03-10T10:00:00Z')).toBe(1)
    expect(await db.health_day.get(healthDayId('2026-03-10'))).toMatchObject({ steps: 6400, hrv_ms: 41, resting_hr: 57, fetched_at: '2026-03-10T10:00:00Z' })
    expect(await db.health_day.count()).toBe(1)
    expect(await db.outbox.count()).toBe(1)
  })

  it('ignores malformed days and values', async () => {
    const odd = { ...day('2026-03-10'), steps: '12' as unknown as number, extra: 5 } as HealthDayData
    await saveHealthDays([odd, day('not-a-date', { steps: 1 })], 'x')
    const rows = await db.health_day.toArray()
    expect(rows).toHaveLength(1)
    expect(rows[0]!.steps).toBeNull()
    expect(rows[0]).not.toHaveProperty('extra')
  })

  it('stores the sleep timeline, skips an identical one and drops a malformed one', async () => {
    const timeline = { v: 1 as const, stages: [[0, 12, 'w'], [12, 400, 'l']] as [number, number, 'w' | 'l'][], stirs: [[90, 1.5]] as [number, number][], out: [], fallAsleepMin: 12 }
    await saveHealthDays([day('2026-03-10', { sleep_timeline: timeline })], 'a')
    await db.outbox.clear()
    expect(await saveHealthDays([day('2026-03-10', { sleep_timeline: structuredClone(timeline) })], 'b')).toBe(0)
    const junk = { v: 2, stages: 'x' } as unknown as typeof timeline
    expect(await saveHealthDays([day('2026-03-10', { sleep_timeline: junk })], 'c')).toBe(0)
    expect((await db.health_day.get(healthDayId('2026-03-10')))!.sleep_timeline).toEqual(timeline)
  })
})

describe('saveFitbitWorkouts', () => {
  const NAME = 'users/me/dataTypes/exercise/dataPoints/123'
  const walk = (fields: Partial<FitbitWorkoutData> = {}): FitbitWorkoutData => ({
    name: NAME,
    date: '2026-10-24',
    start_time: '2026-10-24T22:03:07+05:30',
    end_time: '2026-10-24T22:33:42+05:30',
    exercise_type: 'WALKING',
    display_name: 'Walk',
    active_min: 30.6,
    avg_hr: 99,
    kcal: 144,
    steps: 1552,
    distance_m: 1037.5,
    zone_light_min: 30,
    zone_moderate_min: 0,
    zone_vigorous_min: 0,
    zone_peak_min: 0,
    ...fields,
  })

  it('inserts a visible row with a stable id from Google’s name, queued for sync', async () => {
    expect(await saveFitbitWorkouts([walk()], '2026-10-25T08:00:00Z')).toBe(1)
    expect(fitbitWorkoutId(NAME)).toBe(fitbitWorkoutId(NAME))
    expect(fitbitWorkoutId(NAME)).not.toBe(healthDayId('2026-10-24'))
    expect(await db.fitbit_workout.get(fitbitWorkoutId(NAME))).toMatchObject({
      date: '2026-10-24',
      start_time: '2026-10-24T22:03:07+05:30',
      exercise_type: 'WALKING',
      name: 'Walk',
      kcal: 144,
      hidden: false,
      deleted_at: null,
      source: 'google_health',
      fetched_at: '2026-10-25T08:00:00Z',
      user_id: 'user-1',
    })
    expect((await db.outbox.toArray()).map((o) => o.table)).toEqual(['fitbit_workout'])
  })

  it('updates changed data on refetch but keeps hidden and deleted_at, and skips unchanged rows', async () => {
    await saveFitbitWorkouts([walk()], 'a')
    await repo.update('fitbit_workout', fitbitWorkoutId(NAME), { hidden: true })
    await db.outbox.clear()

    expect(await saveFitbitWorkouts([walk()], 'b')).toBe(0)
    expect(await db.outbox.count()).toBe(0)

    expect(await saveFitbitWorkouts([walk({ kcal: 150, avg_hr: 101 })], 'c')).toBe(1)
    expect(await db.fitbit_workout.get(fitbitWorkoutId(NAME))).toMatchObject({ kcal: 150, avg_hr: 101, steps: 1552, hidden: true, fetched_at: 'c' })
    expect(await db.outbox.count()).toBe(1)

    await repo.softDelete('fitbit_workout', fitbitWorkoutId(NAME))
    await saveFitbitWorkouts([walk({ kcal: 160 })], 'd')
    const row = (await db.fitbit_workout.get(fitbitWorkoutId(NAME)))!
    expect(row).toMatchObject({ kcal: 160, hidden: true })
    expect(row.deleted_at).not.toBeNull()
  })

  it('ignores malformed workouts and values', async () => {
    const bad = [walk({ name: '' }), walk({ name: 'x', date: 'nope' }), walk({ name: 'y', start_time: undefined as unknown as string })]
    await saveFitbitWorkouts([...bad, walk({ steps: '12' as unknown as number })], 'x')
    const rows = await db.fitbit_workout.toArray()
    expect(rows).toHaveLength(1)
    expect(rows[0]!.steps).toBeNull()
  })
})

describe('syncHealthDays', () => {
  it('saves the workouts the Worker sends beside the days', async () => {
    const workout: FitbitWorkoutData = {
      name: 'users/me/dataTypes/exercise/dataPoints/9',
      date: '2026-03-10',
      start_time: '2026-03-10T07:00:00+05:30',
      end_time: '2026-03-10T07:40:00+05:30',
      exercise_type: 'RUNNING',
      display_name: 'Run',
      active_min: 40,
      avg_hr: 150,
      kcal: 410,
      steps: 6000,
      distance_m: 6200,
      zone_light_min: 2,
      zone_moderate_min: 20,
      zone_vigorous_min: 15,
      zone_peak_min: 3,
    }
    const fetchImpl = vi.fn(async () => Response.json({ fetchedAt: 'f', days: [day('2026-03-10', { steps: 6000 })], workouts: [workout], skipped: [] }))
    const result = await syncHealthDays({ getToken: async () => 'tok', fetchImpl: fetchImpl as unknown as typeof fetch, today: '2026-03-10' })
    // Three pieces each send the same day and workout; only the first writes.
    expect(result).toMatchObject({ ok: true, written: 2 })
    expect(await db.fitbit_workout.get(fitbitWorkoutId(workout.name))).toMatchObject({ name: 'Run', distance_m: 6200, hidden: false })
  })

  it('asks the Worker for the missing range with the session token and saves the days', async () => {
    await saveHealthDays([day('2026-03-05', { steps: 1 })], 'x')
    await db.meta.put({ key: HEALTH_REFILL.key, value: { version: HEALTH_REFILL.version } })
    const fetchImpl = vi.fn(async () => Response.json({ fetchedAt: '2026-03-10T08:00:00Z', days: [day('2026-03-10', { resting_hr: 60 })], skipped: [] }))
    const result = await syncHealthDays({ getToken: async () => 'tok', fetchImpl: fetchImpl as unknown as typeof fetch, today: '2026-03-10' })
    expect(result).toEqual({ ok: true, from: '2026-03-06', to: '2026-03-11', days: 1, written: 1 })
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/health/days?from=2026-03-06&to=2026-03-11')
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer tok')
    expect((await db.meta.get(HEALTH_STATUS_KEY))?.value).toMatchObject({ ok: true })
  })

  it('fetches a long range in pieces, oldest first, and keeps the pieces that came in when one fails', async () => {
    const urls: string[] = []
    const fetchImpl = vi.fn(async (url: string) => {
      urls.push(url)
      const from = new URL(url, 'http://x').searchParams.get('from')!
      if (urls.length === 3) throw new TypeError('Failed to fetch')
      return Response.json({ fetchedAt: 'f', days: [day(from, { steps: 1 })] })
    })
    const result = await syncHealthDays({ getToken: async () => 'tok', fetchImpl: fetchImpl as unknown as typeof fetch, today: '2026-03-10' })
    expect(result).toEqual({ ok: false, error: 'network' })
    expect(urls).toEqual([
      '/api/health/days?from=2026-02-09&to=2026-02-19',
      '/api/health/days?from=2026-02-19&to=2026-03-01',
      '/api/health/days?from=2026-03-01&to=2026-03-11',
    ])
    expect((await db.health_day.toArray()).map((r) => r.date).sort()).toEqual(['2026-02-09', '2026-02-19'])
  })

  it('refills the whole window once, resuming after the last piece saved, then goes back to the missing range', async () => {
    await saveHealthDays([day('2026-03-09', { steps: 1 })], 'x')
    const urls: string[] = []
    let fail = true
    const fetchImpl = vi.fn(async (url: string) => {
      urls.push(url)
      if (fail && urls.length === 2) return Response.json({ error: 'google_unavailable' }, { status: 503 })
      return Response.json({ fetchedAt: 'f', days: [] })
    })
    const run = () => syncHealthDays({ getToken: async () => 'tok', fetchImpl: fetchImpl as unknown as typeof fetch, today: '2026-03-10' })
    // Stored days reach yesterday, yet a pending refill goes back 30 days; the second piece fails.
    expect(await run()).toEqual({ ok: false, error: 'google_unavailable' })
    expect(urls).toEqual(['/api/health/days?from=2026-02-09&to=2026-02-19', '/api/health/days?from=2026-02-19&to=2026-03-01'])
    // The next run picks up where it stopped and finishes the refill.
    fail = false
    urls.length = 0
    expect(await run()).toMatchObject({ ok: true, from: '2026-02-19', to: '2026-03-11' })
    expect(urls).toEqual(['/api/health/days?from=2026-02-19&to=2026-03-01', '/api/health/days?from=2026-03-01&to=2026-03-11'])
    expect((await db.meta.get(HEALTH_REFILL.key))?.value).toEqual({ version: HEALTH_REFILL.version })
    // After that, only the usual last few days.
    urls.length = 0
    await run()
    expect(urls).toEqual(['/api/health/days?from=2026-03-08&to=2026-03-11'])
  })

  it('keeps the time of the last good run through a failure', async () => {
    const ok = vi.fn(async () => Response.json({ fetchedAt: 'f', days: [] }))
    await syncHealthDays({ getToken: async () => 'tok', fetchImpl: ok as unknown as typeof fetch, today: '2026-03-10' })
    const okAt = ((await db.meta.get(HEALTH_STATUS_KEY))?.value as { okAt: string }).okAt
    expect(okAt).toBeTruthy()
    const down = vi.fn(async () => Response.json({ error: 'unavailable' }, { status: 503 }))
    await syncHealthDays({ getToken: async () => 'tok', fetchImpl: down as unknown as typeof fetch, today: '2026-03-10' })
    expect((await db.meta.get(HEALTH_STATUS_KEY))?.value).toMatchObject({ ok: false, error: 'unavailable', okAt })
  })

  it('stays silent when not connected, signed out or offline', async () => {
    const notConnected = vi.fn(async () => Response.json({ error: 'not_connected' }, { status: 409 }))
    expect(await syncHealthDays({ getToken: async () => 'tok', fetchImpl: notConnected as unknown as typeof fetch })).toEqual({ ok: false, error: 'not_connected' })
    expect(await syncHealthDays({ getToken: async () => null, fetchImpl: notConnected as unknown as typeof fetch })).toEqual({ ok: false, error: 'signed_out' })
    expect(notConnected).toHaveBeenCalledTimes(1)
    const offline = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })
    expect(await syncHealthDays({ getToken: async () => 'tok', fetchImpl: offline as unknown as typeof fetch })).toEqual({ ok: false, error: 'network' })
    expect(await db.health_day.count()).toBe(0)
  })
})
