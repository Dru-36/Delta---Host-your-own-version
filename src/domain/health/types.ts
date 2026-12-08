import type { MealKcal, SleepTimeline } from '../../../worker/healthMap'

// Inputs to the health scoring. Pure data; no Dexie. The pipeline's `health_day` row type must be
// assignable to HealthDayInput (extra fields are fine).

/** One night and the day it ends: the night of `date` ends on the morning of `date`. */
export interface HealthDayInput {
  /** YYYY-MM-DD, local. */
  date: string
  /** ISO 8601 with the local offset (e.g. 2026-10-25T23:10:00+01:00); Z is read as UTC. */
  sleep_start: string | null
  sleep_end: string | null
  sleep_minutes_asleep: number | null
  sleep_minutes_awake: number | null
  /** Minutes from sleep start to sleep end (time in bed). */
  sleep_minutes_in_period: number | null
  sleep_deep_minutes: number | null
  sleep_light_minutes: number | null
  sleep_rem_minutes: number | null
  sleep_awake_minutes: number | null
  /** 0–100. */
  sleep_efficiency_pct: number | null
  /** Nightly RMSSD, ms. */
  hrv_ms: number | null
  hrv_deep_ms: number | null
  /** Google's daily resting HR, bpm. */
  resting_hr: number | null
  /** Breaths/min. */
  breathing_rate: number | null
  spo2_pct: number | null
  /** Google's nightly skin temperature, its 30-night baseline and its 30-night SD of the deviation, °C. */
  skin_temp_c: number | null
  skin_temp_baseline_c: number | null
  skin_temp_sd_c: number | null
  /** Minutes in Google's %HRR zones: light < 40, moderate 40–59, vigorous 60–84, peak ≥ 85. */
  zone_light_min: number | null
  zone_moderate_min: number | null
  zone_vigorous_min: number | null
  zone_peak_min: number | null
  steps: number | null
  active_zone_minutes: number | null
  /** mL/kg/min. */
  vo2_max: number | null
  /** The night stretch by stretch; absent on rows synced before it existed. */
  sleep_timeline?: SleepTimeline | null
  /** Phase 2 energy and scale fields; absent on rows synced before them. */
  calories_total?: number | null
  calories_active?: number | null
  calories_in?: number | null
  protein_g?: number | null
  carb_g?: number | null
  fat_g?: number | null
  meals?: MealKcal | null
  scale_weight_kg?: number | null
  body_fat_pct?: number | null
}

export type Sex = 'male' | 'female'

export interface WeightEntry {
  date: string
  kg: number
  body_fat_pct?: number | null
}

export interface HealthProfile {
  sex: Sex | 'other' | null
  /** YYYY-MM-DD. */
  date_of_birth: string | null
  height_cm: number | null
  /** Latest weight, if no trend is passed. */
  weight_kg?: number | null
  /** Weight trend, any order. Lean mass needs body fat too. */
  weights?: WeightEntry[]
  /** Your own sleep need, set in Settings; when absent it is learnt from your recent nights. */
  sleep_need_hours?: number | null
  /** Not used by the zone-minute strain (Google's zones are already personal); kept for the UI. */
  max_hr?: number | null
}

/** Optional extra inputs Protocol has and Google doesn't. */
export interface HealthContext {
  /** Minutes of logged strength training by date; a day missing here counts as 0 on a worn day. */
  strengthMinutesByDate?: Record<string, number>
}
