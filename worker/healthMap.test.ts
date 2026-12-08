import { describe, expect, it } from 'vitest'
import {
  civilDate,
  localIso,
  mapHealthDays,
  mapWorkouts,
  num,
  offsetSeconds,
  seconds,
  type ExercisePoint,
  type HealthPayloads,
  type NutritionPoint,
  type SleepPoint,
} from './healthMap'

// Synthetic data in the shapes the Google Health API really sends: int64 as strings, offsets
// and durations as "Ns" strings, zeros omitted, rollups that skip days. No real readings.

const date = (iso: string) => {
  const [year, month, day] = iso.split('-').map(Number)
  return { year, month, day }
}
const src = { recordingMethod: 'DERIVED', device: { displayName: 'Test band' }, platform: 'FITBIT' }

function sleep(opts: {
  start: string
  end: string
  offset?: string
  main?: boolean
  inPeriod: number
  asleep: number
  stages?: Partial<Record<'DEEP' | 'LIGHT' | 'REM' | 'AWAKE', number>>
  omit?: ('minutesAwake' | 'summary')[]
}): SleepPoint {
  const summary: Record<string, unknown> = {
    minutesInSleepPeriod: String(opts.inPeriod),
    minutesAfterWakeUp: '0',
    minutesAsleep: String(opts.asleep),
    minutesAwake: String(opts.inPeriod - opts.asleep),
  }
  if (opts.omit?.includes('minutesAwake')) delete summary.minutesAwake
  if (opts.stages) summary.stagesSummary = Object.entries(opts.stages).map(([type, m]) => ({ type, minutes: String(m), count: '1' }))
  return {
    name: 'users/me/dataTypes/sleep/dataPoints/synthetic',
    dataSource: src,
    sleep: {
      interval: { startTime: opts.start, startUtcOffset: opts.offset, endTime: opts.end, endUtcOffset: opts.offset },
      type: 'STAGES',
      stages: [],
      metadata: { stagesStatus: 'SUCCEEDED', processed: true, ...(opts.main ? { mainSleep: true } : { nap: true }) },
      ...(opts.omit?.includes('summary') ? {} : { summary }),
    },
  } as unknown as SleepPoint
}

const empty: HealthPayloads = { sleep: [], daily: [], zones: [], steps: [], azm: [], exercise: [], totalCalories: [], activeEnergy: [], nutrition: [], weight: [], bodyFat: [] }
const rollup = (iso: string, value: Record<string, unknown>) => {
  const next = new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
  return { civilStartTime: { date: date(iso), time: {} }, civilEndTime: { date: date(next), time: {} }, ...value }
}

describe('value helpers', () => {
  it('reads int64 strings, numbers and nothing else', () => {
    expect(num('61')).toBe(61)
    expect(num(42.5)).toBe(42.5)
    expect(num('')).toBeNull()
    expect(num('abc')).toBeNull()
    expect(num(undefined)).toBeNull()
  })

  it('reads durations and offsets', () => {
    expect(seconds('123s')).toBe(123)
    expect(seconds('123.5s')).toBe(123.5)
    expect(seconds('12')).toBeNull()
    expect(offsetSeconds('3600s')).toBe(3600)
    expect(offsetSeconds('-14400s')).toBe(-14400)
    expect(offsetSeconds(undefined)).toBe(0) // proto3 omits a zero offset
    expect(offsetSeconds('+05:30')).toBe(19800)
  })

  it('formats civil dates and local times with their offset', () => {
    expect(civilDate({ year: 2026, month: 3, day: 7 })).toBe('2026-03-07')
    expect(civilDate({ year: 2026, month: 3 })).toBeNull()
    expect(localIso('2026-03-07T23:30:00Z', '3600s')).toEqual({ iso: '2026-03-08T00:30:00+01:00', date: '2026-03-08' })
    expect(localIso('2026-03-07T02:00:00Z', '-18000s')).toEqual({ iso: '2026-03-06T21:00:00-05:00', date: '2026-03-06' })
    expect(localIso('2026-03-07T02:00:00Z', '19800s')!.iso).toBe('2026-03-07T07:30:00+05:30')
  })
})

describe('sleep', () => {
  it('files a night under the local date it ends, keeping local clock times', () => {
    // Ends 23:15 UTC on the 2nd, which is 07:15 on the 3rd at UTC+8.
    const days = mapHealthDays(
      { ...empty, sleep: [sleep({ start: '2026-02-02T15:00:00Z', end: '2026-02-02T23:15:00Z', offset: '28800s', main: true, inPeriod: 495, asleep: 450, stages: { DEEP: 80, LIGHT: 250, REM: 120, AWAKE: 45 } })] },
      '2026-02-01',
      '2026-02-05',
    )
    expect(days).toHaveLength(1)
    expect(days[0]).toMatchObject({
      date: '2026-02-03',
      sleep_start: '2026-02-02T23:00:00+08:00',
      sleep_end: '2026-02-03T07:15:00+08:00',
      sleep_minutes_asleep: 450,
      sleep_minutes_awake: 45,
      sleep_minutes_in_period: 495,
      sleep_deep_minutes: 80,
      sleep_light_minutes: 250,
      sleep_rem_minutes: 120,
      sleep_awake_minutes: 45,
      sleep_efficiency_pct: 90.9,
    })
  })

  it('assigns a night that crosses midnight, in a negative offset, to its wake date', () => {
    // 22:30 local on the 9th to 06:00 local on the 10th at UTC−5; in UTC it ends on the 10th 11:00.
    const days = mapHealthDays(
      { ...empty, sleep: [sleep({ start: '2026-01-10T03:30:00Z', end: '2026-01-10T11:00:00Z', offset: '-18000s', main: true, inPeriod: 450, asleep: 420 })] },
      '2026-01-10',
      '2026-01-11',
    )
    expect(days.map((d) => [d.date, d.sleep_start, d.sleep_end])).toEqual([['2026-01-10', '2026-01-09T22:30:00-05:00', '2026-01-10T06:00:00-05:00']])
  })

  it('picks the main sleep over a longer nap on the same date, and the longest without a main flag', () => {
    const main = sleep({ start: '2026-01-04T23:30:00Z', end: '2026-01-05T05:00:00Z', main: true, inPeriod: 330, asleep: 300 })
    const nap = sleep({ start: '2026-01-05T12:00:00Z', end: '2026-01-05T18:00:00Z', inPeriod: 360, asleep: 340 })
    const shortNap = sleep({ start: '2026-01-06T13:00:00Z', end: '2026-01-06T13:40:00Z', inPeriod: 40, asleep: 35 })
    const longNap = sleep({ start: '2026-01-06T01:00:00Z', end: '2026-01-06T04:00:00Z', inPeriod: 180, asleep: 170 })
    const days = mapHealthDays({ ...empty, sleep: [nap, main, shortNap, longNap] }, '2026-01-05', '2026-01-07')
    expect(days.map((d) => [d.date, d.sleep_minutes_in_period])).toEqual([
      ['2026-01-05', 330],
      ['2026-01-06', 180],
    ])
  })

  it('reads an omitted minute count as 0 when the summary exists, and stage minutes only for staged sleep', () => {
    const days = mapHealthDays(
      {
        ...empty,
        sleep: [
          // All asleep: minutesAwake omitted by proto3; no REM stage at all.
          sleep({ start: '2026-01-01T23:00:00Z', end: '2026-01-02T06:00:00Z', main: true, inPeriod: 420, asleep: 420, stages: { DEEP: 90, LIGHT: 330 }, omit: ['minutesAwake'] }),
          // Classic sleep: no stagesSummary.
          sleep({ start: '2026-01-02T23:00:00Z', end: '2026-01-03T06:00:00Z', main: true, inPeriod: 420, asleep: 400 }),
          // No summary at all.
          sleep({ start: '2026-01-03T23:00:00Z', end: '2026-01-04T06:00:00Z', main: true, inPeriod: 420, asleep: 400, omit: ['summary'] }),
        ],
      },
      '2026-01-01',
      '2026-01-08',
    )
    const [a, b, c] = days
    expect(a).toMatchObject({ sleep_minutes_awake: 0, sleep_rem_minutes: 0, sleep_awake_minutes: 0, sleep_deep_minutes: 90, sleep_efficiency_pct: 100 })
    expect(b).toMatchObject({ sleep_minutes_asleep: 400, sleep_deep_minutes: null, sleep_rem_minutes: null, sleep_awake_minutes: null })
    expect(c).toMatchObject({ sleep_start: '2026-01-03T23:00:00+00:00', sleep_minutes_asleep: null, sleep_efficiency_pct: null })
  })

  it('keeps the night stretch by stretch, in minutes from lying down', () => {
    const at = (min: number) => new Date(Date.parse('2026-02-02T15:00:00Z') + min * 60_000).toISOString()
    const stretch = (a: number, b: number, type?: string) => ({ startTime: at(a), startUtcOffset: '28800s', endTime: at(b), endUtcOffset: '28800s', ...(type ? { type } : {}) })
    const point = sleep({ start: at(0), end: at(60), offset: '28800s', main: true, inPeriod: 60, asleep: 50, stages: { DEEP: 20, LIGHT: 30, AWAKE: 10 } })
    Object.assign(point.sleep!, {
      // Out of order, with a half-minute stretch and an unknown type, as a real payload might be.
      stages: [stretch(10, 30.5, 'LIGHT'), stretch(0, 10, 'AWAKE'), stretch(30.5, 60, 'DEEP'), stretch(40, 41, 'SLEEP_STAGE_TYPE_UNSPECIFIED')],
      shortAwakenings: [stretch(45, 46.5, 'AWAKE')],
      outOfBedSegments: [stretch(5, 8), { startTime: at(9) }],
    })
    ;(point.sleep!.summary as Record<string, unknown>).minutesToFallAsleep = '10'
    const [day] = mapHealthDays({ ...empty, sleep: [point] }, '2026-02-01', '2026-02-05')
    expect(day!.sleep_timeline).toEqual({
      v: 1,
      stages: [[0, 10, 'w'], [10, 20.5, 'l'], [30.5, 29.5, 'd']],
      stirs: [[45, 1.5]],
      out: [[5, 3]],
      fallAsleepMin: 10,
    })
  })

  it('maps a classic night to asleep and restless, and leaves the timeline null without stages', () => {
    const at = (min: number) => new Date(Date.parse('2026-01-02T23:00:00Z') + min * 60_000).toISOString()
    const classic = sleep({ start: at(0), end: at(30), main: true, inPeriod: 30, asleep: 25 })
    Object.assign(classic.sleep!, { type: 'CLASSIC', stages: [{ startTime: at(0), endTime: at(25), type: 'ASLEEP' }, { startTime: at(25), endTime: at(30), type: 'RESTLESS' }] })
    const bare = sleep({ start: '2026-01-03T23:00:00Z', end: '2026-01-04T06:00:00Z', main: true, inPeriod: 420, asleep: 400 })
    const [a, b] = mapHealthDays({ ...empty, sleep: [classic, bare] }, '2026-01-01', '2026-01-08')
    expect(a!.sleep_timeline).toEqual({ v: 1, stages: [[0, 25, 'a'], [25, 5, 's']], stirs: [], out: [], fallAsleepMin: null })
    expect(b!.sleep_timeline).toBeNull()
  })

  it('drops nights that end outside the range (the UTC window is wider)', () => {
    const days = mapHealthDays(
      { ...empty, sleep: [sleep({ start: '2026-01-01T22:00:00Z', end: '2026-01-02T06:00:00Z', main: true, inPeriod: 480, asleep: 450 })] },
      '2026-01-03',
      '2026-01-05',
    )
    expect(days).toEqual([])
  })
})

describe('daily types and rollups', () => {
  const payloads: HealthPayloads = {
    ...empty,
    daily: [
      { dailyHeartRateVariability: { date: date('2026-05-01'), averageHeartRateVariabilityMilliseconds: 41.25, deepSleepRootMeanSquareOfSuccessiveDifferencesMilliseconds: 38.5 } },
      { dailyRestingHeartRate: { date: date('2026-05-01'), beatsPerMinute: '58' } },
      { dailyRespiratoryRate: { date: date('2026-05-01'), breathsPerMinute: 14.2 } },
      { dailyOxygenSaturation: { date: date('2026-05-01'), averagePercentage: 96.4 } },
      { dailySleepTemperatureDerivations: { date: date('2026-05-01'), nightlyTemperatureCelsius: 33.9, baselineTemperatureCelsius: 34.1, relativeNightlyStddev30dCelsius: 0.3 } },
      { dailyVo2Max: { date: date('2026-05-02'), vo2Max: 44.5 } },
      // Out of range: ignored.
      { dailyRestingHeartRate: { date: date('2026-05-09'), beatsPerMinute: '60' } },
    ],
    zones: [
      rollup('2026-05-01', { timeInHeartRateZone: { timeInHeartRateZones: [{ heartRateZone: 'LIGHT', duration: '1830s' }, { heartRateZone: 'MODERATE', duration: '600.5s' }] } }),
      // 2026-05-02 omitted: no data that day.
      rollup('2026-05-03', { timeInHeartRateZone: { timeInHeartRateZones: [{ heartRateZone: 'PEAK', duration: '120s' }, { heartRateZone: 'VIGOROUS', duration: '300s' }] } }),
    ],
    steps: [rollup('2026-05-01', { steps: { countSum: '8123' } }), rollup('2026-05-03', { steps: {} })],
    azm: [rollup('2026-05-01', { activeZoneMinutes: { sumInFatBurnHeartZone: '12', sumInCardioHeartZone: '8' } })],
  }
  const days = mapHealthDays(payloads, '2026-05-01', '2026-05-04')
  const on = (d: string) => days.find((x) => x.date === d)!

  it('maps each daily type to its date, converting int64 strings', () => {
    expect(on('2026-05-01')).toMatchObject({
      hrv_ms: 41.25,
      hrv_deep_ms: 38.5,
      resting_hr: 58,
      breathing_rate: 14.2,
      spo2_pct: 96.4,
      skin_temp_c: 33.9,
      skin_temp_baseline_c: 34.1,
      skin_temp_sd_c: 0.3,
      vo2_max: null,
    })
    expect(on('2026-05-02').vo2_max).toBe(44.5)
    expect(days.map((d) => d.date)).toEqual(['2026-05-01', '2026-05-02', '2026-05-03'])
  })

  it('turns zone durations into minutes, with omitted zones 0 and omitted days null', () => {
    expect(on('2026-05-01')).toMatchObject({ zone_light_min: 30.5, zone_moderate_min: 10, zone_vigorous_min: 0, zone_peak_min: 0 })
    expect(on('2026-05-02')).toMatchObject({ zone_light_min: null, steps: null, active_zone_minutes: null })
    expect(on('2026-05-03')).toMatchObject({ zone_light_min: 0, zone_vigorous_min: 5, zone_peak_min: 2 })
  })

  it('reads step and Active Zone Minute sums, with omitted members as 0', () => {
    expect(on('2026-05-01')).toMatchObject({ steps: 8123, active_zone_minutes: 20 })
    expect(on('2026-05-03').steps).toBe(0)
    expect(on('2026-05-03').active_zone_minutes).toBeNull()
  })

  it('returns every field on every day, null when missing', () => {
    for (const d of days) expect(Object.keys(d)).toHaveLength(36)
    expect(mapHealthDays(empty, '2026-05-01', '2026-05-04')).toEqual([])
  })
})

describe('workouts', () => {
  /** An exercise point in the captured shape, with invented values. */
  function exercise(id: string, start: string, end: string, fields: Record<string, unknown> = {}): ExercisePoint {
    return {
      name: `users/me/dataTypes/exercise/dataPoints/${id}`,
      dataSource: { recordingMethod: 'PASSIVELY_MEASURED', device: { formFactor: 'FITNESS_BAND', displayName: 'Test band' }, platform: 'FITBIT' },
      exercise: {
        interval: { startTime: start, startUtcOffset: '19800s', endTime: end, endUtcOffset: '19800s' },
        exerciseType: 'WALKING',
        metricsSummary: {
          caloriesKcal: 151,
          distanceMillimeters: 1204500,
          steps: '1688',
          averagePaceSecondsPerMeter: 1.62,
          averageHeartRateBeatsPerMinute: '104',
          heartRateZoneDurations: { lightTime: '1500s', moderateTime: '330s', vigorousTime: '0s', peakTime: '0s' },
        },
        exerciseMetadata: {},
        displayName: 'Walk',
        activeDuration: '1835s',
        ...fields,
      },
    } as unknown as ExercisePoint
  }

  it('maps a walk to local times, minutes and metres, converting int64 strings', () => {
    const [w] = mapWorkouts([exercise('1', '2026-10-24T16:33:07.200Z', '2026-10-24T17:03:42.200Z')], '2026-10-24', '2026-10-25')
    expect(w).toEqual({
      name: 'users/me/dataTypes/exercise/dataPoints/1',
      date: '2026-10-24',
      start_time: '2026-10-24T22:03:07+05:30',
      end_time: '2026-10-24T22:33:42+05:30',
      exercise_type: 'WALKING',
      display_name: 'Walk',
      active_min: 30.6,
      avg_hr: 104,
      kcal: 151,
      steps: 1688,
      distance_m: 1204.5,
      zone_light_min: 25,
      zone_moderate_min: 5.5,
      zone_vigorous_min: 0,
      zone_peak_min: 0,
    })
  })

  it('drops motorcycle rides and other non-training types', () => {
    const ride = exercise('2', '2026-10-24T04:00:00Z', '2026-10-24T04:40:00Z', { exerciseType: 'MOTORCYCLE', displayName: 'Motorcycle' })
    const walk = exercise('3', '2026-10-24T12:00:00Z', '2026-10-24T12:30:00Z')
    expect(mapWorkouts([ride, walk, ride], '2026-10-24', '2026-10-25').map((w) => w.exercise_type)).toEqual(['WALKING'])
  })

  it('reads omitted zones as 0 when a summary exists, null without one, and falls back to end − start', () => {
    const run = exercise('4', '2026-10-25T01:00:00Z', '2026-10-25T01:45:30Z', {
      exerciseType: 'RUNNING',
      displayName: 'Run',
      activeDuration: undefined,
      metricsSummary: { caloriesKcal: 402.6, heartRateZoneDurations: { moderateTime: '900s' } },
    })
    const bare = exercise('5', '2026-10-25T10:00:00Z', '2026-10-25T10:20:00Z', { exerciseType: 'YOGA', displayName: 'Yoga', activeDuration: '1200s', metricsSummary: undefined })
    const [a, b] = mapWorkouts([run, bare], '2026-10-25', '2026-10-26')
    expect(a).toMatchObject({ active_min: 45.5, kcal: 403, steps: null, distance_m: null, avg_hr: null, zone_light_min: 0, zone_moderate_min: 15, zone_vigorous_min: 0, zone_peak_min: 0 })
    expect(b).toMatchObject({ active_min: 20, kcal: null, zone_light_min: null, zone_peak_min: null })
  })

  it('files by local start date, oldest first, and drops points without a name, an interval or in range', () => {
    // 20:00 UTC on the 24th is 01:30 on the 25th at +05:30.
    const late = exercise('6', '2026-10-24T20:00:00Z', '2026-10-24T20:30:00Z')
    const early = exercise('7', '2026-10-24T19:00:00Z', '2026-10-24T19:30:00Z')
    const outside = exercise('8', '2026-10-26T20:00:00Z', '2026-10-26T20:30:00Z')
    const nameless = { ...exercise('9', '2026-10-25T05:00:00Z', '2026-10-25T05:30:00Z'), name: undefined }
    const noInterval = exercise('10', '2026-10-25T05:00:00Z', '2026-10-25T05:30:00Z', { interval: undefined })
    const ws = mapWorkouts([late, outside, nameless, noInterval, early], '2026-10-25', '2026-10-26')
    expect(ws.map((w) => [w.name.split('/').pop(), w.date])).toEqual([
      ['7', '2026-10-25'],
      ['6', '2026-10-25'],
    ])
  })
})

describe('energy', () => {
  it('reads total calories and active energy from kcalSum, rounded', () => {
    const [d] = mapHealthDays(
      { ...empty, totalCalories: [rollup('2026-06-01', { totalCalories: { kcalSum: 2410.6 } })], activeEnergy: [rollup('2026-06-01', { activeEnergyBurned: { kcalSum: '612.2' } })] },
      '2026-06-01',
      '2026-06-02',
    )
    expect(d).toMatchObject({ calories_total: 2411, calories_active: 612 })
  })

  it('falls back to the first number in the value when kcalSum is named otherwise', () => {
    const [d] = mapHealthDays(
      { ...empty, totalCalories: [rollup('2026-06-01', { totalCalories: { unit: 'kcal', kilocalories: 2399.4 } })], activeEnergy: [rollup('2026-06-01', { activeEnergyBurned: {} })] },
      '2026-06-01',
      '2026-06-02',
    )
    expect(d).toMatchObject({ calories_total: 2399, calories_active: null })
  })
})

describe('food log', () => {
  const entry = (start: string, meal: string | undefined, kcal: number, macros: { carb?: number; fat?: number; protein?: number; carbNutrient?: number } = {}): NutritionPoint => {
    const nutrients: { nutrient: string; quantity: { grams: number } }[] = []
    if (macros.protein !== undefined) nutrients.push({ nutrient: 'PROTEIN', quantity: { grams: macros.protein } })
    if (macros.carbNutrient !== undefined) nutrients.push({ nutrient: 'CARBOHYDRATES', quantity: { grams: macros.carbNutrient } })
    return {
      nutritionLog: {
        interval: { startTime: start, startUtcOffset: '19800s', endTime: start, endUtcOffset: '19800s' },
        energy: { kcal },
        ...(macros.carb !== undefined ? { totalCarbohydrate: { grams: macros.carb } } : {}),
        ...(macros.fat !== undefined ? { totalFat: { grams: macros.fat } } : {}),
        nutrients,
        ...(meal ? { mealType: meal } : {}),
      },
    }
  }

  it('sums a day’s entries and buckets them into four meals', () => {
    const days = mapHealthDays(
      {
        ...empty,
        nutrition: [
          entry('2026-07-01T01:00:00Z', 'BEFORE_BREAKFAST', 60.4, { carb: 12.25, protein: 1 }),
          entry('2026-07-01T02:30:00Z', 'BREAKFAST', 420, { carb: 50, fat: 12.5, protein: 22.04 }),
          // No totalCarbohydrate: the CARBOHYDRATES nutrient stands in.
          entry('2026-07-01T07:30:00Z', 'LUNCH', 700, { fat: 20, protein: 35, carbNutrient: 80 }),
          entry('2026-07-01T10:00:00Z', 'ANYTIME', 150.2),
          entry('2026-07-01T11:00:00Z', undefined, 90),
          entry('2026-07-01T14:30:00Z', 'DINNER', 650, { carb: 60, fat: 25, protein: 40 }),
        ],
      },
      '2026-07-01',
      '2026-07-03',
    )
    expect(days).toHaveLength(1)
    expect(days[0]).toMatchObject({
      date: '2026-07-01',
      calories_in: 2071,
      carb_g: 202.3,
      fat_g: 57.5,
      protein_g: 98,
      meals: { breakfast: 480, lunch: 700, dinner: 650, snacks: 240 },
    })
  })

  it('files an entry by its local date, and leaves days with nothing logged null', () => {
    // 20:00 UTC on the 1st is 01:30 on the 2nd at +05:30.
    const days = mapHealthDays(
      { ...empty, nutrition: [entry('2026-07-01T20:00:00Z', 'SNACK', 100)], steps: [rollup('2026-07-01', { steps: { countSum: '10' } })] },
      '2026-07-01',
      '2026-07-03',
    )
    expect(days.map((d) => [d.date, d.calories_in, d.meals])).toEqual([
      ['2026-07-01', null, null],
      ['2026-07-02', 100, { breakfast: 0, lunch: 0, dinner: 0, snacks: 100 }],
    ])
    expect(days[0]).toMatchObject({ protein_g: null, carb_g: null, fat_g: null })
  })
})

describe('scale readings', () => {
  const weigh = (physicalTime: string, grams: number | string) => ({ weight: { sampleTime: { physicalTime, utcOffset: '19800s' }, weightGrams: grams } })
  const fat = (physicalTime: string, percentage: number) => ({ bodyFat: { sampleTime: { physicalTime, utcOffset: '19800s' }, percentage } })

  it('keeps the day’s last reading, on its local date', () => {
    const days = mapHealthDays(
      {
        ...empty,
        weight: [
          weigh('2026-08-02T03:00:00Z', 74860),
          weigh('2026-08-02T01:00:00Z', 75120),
          // 19:00 UTC on the 2nd is 00:30 on the 3rd at +05:30.
          weigh('2026-08-02T19:00:00Z', '74460'),
          // 19:00 UTC on 31 July is 1 August locally: outside the range.
          weigh('2026-07-31T19:00:00Z', 76000),
        ],
        bodyFat: [fat('2026-08-02T01:00:00Z', 21.84), fat('2026-08-02T03:00:00Z', 21.46)],
      },
      '2026-08-02',
      '2026-08-04',
    )
    expect(days.map((d) => [d.date, d.scale_weight_kg, d.body_fat_pct])).toEqual([
      ['2026-08-02', 74.9, 21.5],
      ['2026-08-03', 74.5, null],
    ])
  })

  it('falls back to the civil time’s date without a physical time', () => {
    const days = mapHealthDays(
      {
        ...empty,
        weight: [
          { weight: { sampleTime: { civilTime: { date: date('2026-08-05') } }, weightGrams: 73000 } },
          { weight: { sampleTime: { civilTime: '2026-08-06T07:00:00' }, weightGrams: 72960 } },
        ],
      },
      '2026-08-05',
      '2026-08-07',
    )
    expect(days.map((d) => [d.date, d.scale_weight_kg])).toEqual([
      ['2026-08-05', 73],
      ['2026-08-06', 73],
    ])
  })
})
