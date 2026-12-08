// Test fixtures: blank and synthetic health_day rows. Deterministic (no Math.random).
import { shiftDate } from './days'
import type { HealthDayInput, HealthProfile } from './types'

export function blankDay(date: string, over: Partial<HealthDayInput> = {}): HealthDayInput {
  return {
    date,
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
    ...over,
  }
}

/** Small deterministic wobble in [−1, 1]. */
export const wobble = (i: number): number => Math.sin(i * 2.399) * 0.9 + Math.sin(i * 0.7) * 0.1

/** A typical night ending on `date`: 23:00 → 07:00 local, 7.4 h asleep, staged. */
export function typicalDay(
  date: string,
  i: number,
  over: Partial<HealthDayInput> = {},
): HealthDayInput {
  return blankDay(date, {
    sleep_start: `${shiftDate(date, -1)}T23:00:00+01:00`,
    sleep_end: `${date}T07:00:00+01:00`,
    sleep_minutes_asleep: 444,
    sleep_minutes_awake: 36,
    sleep_minutes_in_period: 480,
    sleep_deep_minutes: 66,
    sleep_light_minutes: 270,
    sleep_rem_minutes: 108,
    sleep_awake_minutes: 36,
    sleep_efficiency_pct: 92.5,
    hrv_ms: 50 * (1 + 0.06 * wobble(i)),
    resting_hr: 55 + Math.round(wobble(i + 3)),
    breathing_rate: 14.5 + 0.2 * wobble(i + 5),
    spo2_pct: 97 + 0.5 * wobble(i + 7),
    skin_temp_c: 33.5 + 0.1 * wobble(i + 9),
    skin_temp_baseline_c: 33.5,
    skin_temp_sd_c: 0.2,
    zone_light_min: 300,
    zone_moderate_min: 30,
    zone_vigorous_min: i % 2 === 0 ? 30 : 0,
    zone_peak_min: i % 2 === 0 ? 5 : 0,
    steps: 9000,
    active_zone_minutes: 60,
    ...over,
  })
}

/** `n` consecutive typical days ending on `end`. */
export function typicalDays(
  end: string,
  n: number,
  over: (i: number, date: string) => Partial<HealthDayInput> = () => ({}),
): HealthDayInput[] {
  return Array.from({ length: n }, (_, i) => {
    const date = shiftDate(end, i - n + 1)
    return typicalDay(date, i, over(i, date))
  })
}

export const PROFILE: HealthProfile = {
  sex: 'male',
  date_of_birth: '1990-04-01',
  height_cm: 180,
  weight_kg: 80,
}

/**
 * A staged night of 456 minutes from lying down: 14 to fall asleep, four REM periods, three
 * wake-ups, four brief stirs and four minutes out of bed. Deep 101, REM 113, light 210, awake 32.
 */
export const sampleTimeline = (): NonNullable<HealthDayInput['sleep_timeline']> => ({
  v: 1,
  stages: [
    [0, 14, 'w'], [14, 26, 'l'], [40, 48, 'd'], [88, 16, 'l'], [104, 18, 'r'],
    [122, 2, 'w'], [124, 46, 'l'], [170, 35, 'd'], [205, 25, 'l'], [230, 28, 'r'],
    [258, 4, 'w'], [262, 38, 'l'], [300, 18, 'd'], [318, 27, 'l'], [345, 37, 'r'],
    [382, 6, 'w'], [388, 32, 'l'], [420, 30, 'r'], [450, 6, 'w'],
  ],
  stirs: [[62, 1], [148, 1.5], [276, 1], [332, 2]],
  out: [[383, 4]],
  fallAsleepMin: null,
})

/** A row for that night, 23:12 → 06:48 on the morning of `date`. */
export function sampleNight(date: string, over: Partial<HealthDayInput> = {}): HealthDayInput {
  return blankDay(date, {
    sleep_start: `${shiftDate(date, -1)}T23:12:00+05:30`,
    sleep_end: `${date}T06:48:00+05:30`,
    sleep_minutes_asleep: 424,
    sleep_minutes_awake: 32,
    sleep_minutes_in_period: 456,
    sleep_deep_minutes: 101,
    sleep_light_minutes: 210,
    sleep_rem_minutes: 113,
    sleep_awake_minutes: 32,
    sleep_efficiency_pct: 93,
    sleep_timeline: sampleTimeline(),
    ...over,
  })
}
