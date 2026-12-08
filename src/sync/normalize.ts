import type { BaseRow } from '../db/types'

// Postgres `numeric` can arrive from the API as a string (e.g. "62.5"). Maths on strings
// silently goes wrong, so coerce every known numeric column back to a number on the way in.
const NUMERIC_COLUMNS = new Set([
  'weight_kg',
  'distance_km',
  'height_cm',
  'kcal',
  'protein_g',
  'carb_g',
  'fat_g',
  'grams',
  'quantity',
  'servings_made',
  'cooked_weight_g',
  'maintenance_kcal',
  'goal_rate_pct',
  'cm',
  'bar_kg',
  'rir',
  // health_day
  'sleep_efficiency_pct',
  'hrv_ms',
  'hrv_deep_ms',
  'breathing_rate',
  'spo2_pct',
  'skin_temp_c',
  'skin_temp_baseline_c',
  'skin_temp_sd_c',
  'zone_light_min',
  'zone_moderate_min',
  'zone_vigorous_min',
  'zone_peak_min',
  'vo2_max',
  'calories_total',
  'calories_active',
  'calories_in',
  'scale_weight_kg',
  'body_fat_pct',
  // fitbit_workout
  'active_min',
  'distance_m',
])

export function normalizeRow<T extends BaseRow>(row: T): T {
  const out = { ...row } as Record<string, unknown>
  for (const [k, v] of Object.entries(out)) {
    if (typeof v === 'string' && NUMERIC_COLUMNS.has(k) && v.trim() !== '' && !Number.isNaN(Number(v))) out[k] = Number(v)
  }
  return out as T
}
