import type { MealKcal, SleepTimeline } from '../../worker/healthMap'
import type { LocalDate } from '../domain/dates'

/** Columns every synced table carries. Timestamps are ISO strings. */
export interface BaseRow {
  id: string
  user_id: string
  created_at: string
  updated_at: string
  deleted_at: string | null
  synced_at: string | null
}

export type Sex = 'male' | 'female'
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'very_active'
export type Theme = 'dark' | 'light'
export type TrackingType = 'weight_reps' | 'bodyweight' | 'cardio'
export type SetType = 'normal' | 'warmup' | 'drop' | 'failure'
export type ProgressionRule = 'double' | 'linear' | 'off'

export interface Profile extends BaseRow {
  sex: Sex | null
  date_of_birth: LocalDate | null
  height_cm: number | null
  activity_level: ActivityLevel | null
  theme: Theme
  /** 'manual' pauses weekly proposals. Missing on rows written before Milestone 5. */
  target_mode?: TargetMode
  /** Your own protein and fat targets in grams; carbs always fill the remaining calories. */
  macro_override?: MacroOverride | null
  /** Date of the last weekly check-in (or onboarding), which decides when the next is due. */
  last_check_in?: LocalDate | null
  /** Maintain, cut or gain. Missing on rows written before goals, which means maintain. */
  goal?: Goal
  /** Planned change in body weight per week, as a percentage of trend weight (cut or gain). */
  goal_rate_pct?: number | null
  /** Settings from migration 014; missing or null means the app's default. Your own sleep need in minutes. */
  sleep_need_min?: number | null
  bar_kg?: number | null
  /** The plates your gym has, kg, any order. */
  plates_kg?: number[] | null
  /** Daily steps goal (migration 018); missing or null means 10,000. */
  steps_goal?: number | null
}

export type Goal = 'maintain' | 'cut' | 'gain'

export type TargetMode = 'adaptive' | 'manual'
export interface MacroOverride {
  protein_g: number
  fat_g: number
}

export interface Exercise extends BaseRow {
  name: string
  tracking_type: TrackingType
  primary_muscle: string
  secondary_muscles: string[]
  equipment: string | null
  is_custom: boolean
  archived: boolean
}

export interface Routine extends BaseRow {
  name: string
  /** 0 = Sunday … 6 = Saturday */
  weekdays: number[]
  sort_order: number
  archived: boolean
}

export interface PlannedSet {
  set_type: SetType
  target_reps_min: number | null
  target_reps_max: number | null
  target_kg: number | null
}

export interface RoutineExercise extends BaseRow {
  routine_id: string
  exercise_id: string
  sort_order: number
  superset_group: number | null
  planned_sets: PlannedSet[]
  /** How targets move from session to session. Missing or null means double progression. */
  progression?: ProgressionRule | null
}

export interface WorkoutSession extends BaseRow {
  routine_id: string | null
  started_at: string
  finished_at: string | null
  note: string | null
}

export interface SessionExercise extends BaseRow {
  session_id: string
  exercise_id: string
  sort_order: number
  superset_group: number | null
  note: string | null
}

export interface SessionSet extends BaseRow {
  session_exercise_id: string
  set_number: number
  set_type: SetType
  weight_kg: number | null
  reps: number | null
  duration_seconds: number | null
  distance_km: number | null
  completed_at: string | null
  /** Reps in reserve, 0 = taken to failure. Missing on sets logged before effort existed. */
  rir?: number | null
}

export type TargetSource = 'formula' | 'adaptive' | 'manual'

export interface Target extends BaseRow {
  effective_date: LocalDate
  /** The calories to eat: maintenance, less a deficit or plus a surplus for the goal. */
  kcal: number
  /**
   * The maintenance estimate behind `kcal`, which the weekly check-in moves. Missing on rows
   * written before goals, when the target always equalled maintenance.
   */
  maintenance_kcal?: number | null
  protein_g: number
  carb_g: number
  fat_g: number
  source: TargetSource
  inputs: Record<string, unknown> | null
}

/** 'dish' is a ready-made dish with published values per serving (built-in INDB dishes). */
export type FoodKind = 'ingredient' | 'packaged' | 'dish'
export type FoodBasis = '100g' | '100ml'
export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snacks'
export type LogMethod = 'grams' | 'unit' | 'servings' | 'cooked_weight'

export interface FoodItem extends BaseRow {
  name: string
  kind: FoodKind
  /** Nutrition is per 100 g, or per 100 ml for liquids. Quantities use the same base. */
  basis: FoodBasis
  kcal: number
  protein_g: number
  carb_g: number
  fat_g: number
  barcode: string | null
  source: string
  archived: boolean
  /** A caveat shown with the food. Missing on rows written before built-in dishes. */
  note?: string | null
}

export interface FoodUnit extends BaseRow {
  food_item_id: string
  label: string
  grams: number
}

export interface Recipe extends BaseRow {
  name: string
  servings_made: number
  cooked_weight_g: number | null
  archived: boolean
  /** Where a built-in recipe comes from; null or missing for the user's own. */
  source?: string | null
  /** What one serving is called ("chapati", "bowl"), so logs read "2 chapati". */
  serving_label?: string | null
  /** A caveat shown with the recipe, e.g. that it counts all of the frying oil. */
  note?: string | null
}

export interface RecipeIngredient extends BaseRow {
  recipe_id: string
  food_item_id: string
  /** As entered: grams, or a count of the chosen unit. */
  quantity: number
  food_unit_id: string | null
  /** Always stored, whatever unit was entered. */
  grams: number
}

/** A recipe's batch as cooked that day, when it differed from the saved recipe. */
export interface BatchSnapshot {
  ingredients: { food_item_id: string; name: string; grams: number }[]
  servings_made: number
  cooked_weight_g: number | null
}

export interface DiaryEntry extends BaseRow {
  date: LocalDate
  meal: Meal
  food_item_id: string | null
  recipe_id: string | null
  log_method: LogMethod
  /** As entered: grams, unit count, servings, or grams of the cooked dish. */
  quantity: number
  /** The unit chosen when log_method is 'unit'. */
  food_unit_id: string | null
  /** Grams (or ml) eaten; for 'servings' it's null unless a cooked weight was known. */
  grams: number | null
  /** Nutrition at the time of logging, so later edits never change past days. */
  kcal: number
  protein_g: number
  carb_g: number
  fat_g: number
  batch_snapshot: BatchSnapshot | null
  /** Set when the entry came from AI meal logging, to measure how often the AI was right. */
  ai_meta?: AiMeta | null
}

/** What the AI suggested for an entry, and whether it was changed before saving. */
export interface AiMeta {
  /** The words the item came from, e.g. "2 rotis". */
  said: string
  /** The food the AI's reading matched first ('' when nothing matched). */
  suggested: string
  changed_match: boolean
  changed_amount: boolean
  confidence: 'high' | 'medium' | 'low'
}

export interface DayLog extends BaseRow {
  date: LocalDate
  weight_kg: number | null
  food_complete: boolean
  /** Marked as a planned rest day, which keeps the streak. Local rows from before it existed lack it: read as false. */
  rest_day: boolean
}

/**
 * One local date's Google Health (Fitbit) data: the night that ended on that date and that
 * day's activity. Fetched by the Worker, trimmed to these fields; scores are never stored.
 * Every number is null when Google had nothing for it.
 */
export interface HealthDay extends BaseRow {
  date: LocalDate
  /** Main sleep, as local time with its UTC offset, e.g. "2026-01-02T06:30:00+01:00". */
  sleep_start: string | null
  sleep_end: string | null
  sleep_minutes_asleep: number | null
  sleep_minutes_awake: number | null
  sleep_minutes_in_period: number | null
  /** Stage minutes: null for sleep without stages. */
  sleep_deep_minutes: number | null
  sleep_light_minutes: number | null
  sleep_rem_minutes: number | null
  sleep_awake_minutes: number | null
  /** Asleep ÷ in sleep period, as a percentage (one decimal). */
  sleep_efficiency_pct: number | null
  /** Google's nightly average HRV (RMSSD), ms. */
  hrv_ms: number | null
  /** RMSSD in deep sleep, ms. Never mix with hrv_ms in one baseline. */
  hrv_deep_ms: number | null
  resting_hr: number | null
  /** Breaths per minute during sleep. */
  breathing_rate: number | null
  spo2_pct: number | null
  /** Nightly skin temperature, Google's 30-night baseline and its relative stddev, °C. */
  skin_temp_c: number | null
  skin_temp_baseline_c: number | null
  skin_temp_sd_c: number | null
  /** Minutes in each Fitbit heart-rate zone that day (one decimal). */
  zone_light_min: number | null
  zone_moderate_min: number | null
  zone_vigorous_min: number | null
  zone_peak_min: number | null
  steps: number | null
  active_zone_minutes: number | null
  vo2_max: number | null
  /** The main sleep, stretch by stretch (jsonb); null when Google sent no stages. */
  sleep_timeline: SleepTimeline | null
  /** Burned that day, kcal: Google's total (resting + active) and active alone. */
  calories_total: number | null
  calories_active: number | null
  /** Eaten, from the Fitbit food log: kcal, macros in grams, kcal by meal (jsonb). */
  calories_in: number | null
  protein_g: number | null
  carb_g: number | null
  fat_g: number | null
  meals: MealKcal | null
  /** The day's last reading from a Fitbit-linked scale. A weigh-in typed in Delta (day_log) wins. */
  scale_weight_kg: number | null
  body_fat_pct: number | null
  /** Where the data came from: 'google_health'. */
  source: string
  /** When the Worker fetched the data this row holds. */
  fetched_at: string
}

export const MEASUREMENT_SITES = [
  'waist',
  'chest',
  'hips',
  'neck',
  'shoulders',
  'arm_left',
  'arm_right',
  'thigh_left',
  'thigh_right',
  'calf_left',
  'calf_right',
] as const
export type MeasurementSite = (typeof MEASUREMENT_SITES)[number]

/** One body measurement: a site on a local date, in cm. The id comes from the date and site. */
export interface BodyMeasurement extends BaseRow {
  date: LocalDate
  site: MeasurementSite
  cm: number
}

/**
 * A workout Fitbit recorded (a walk, a run, a class), one row per Google data point. Transport is
 * never stored. Read-only except `hidden`, which removes it from History and the streak.
 */
export interface FitbitWorkout extends BaseRow {
  /** Local date it started on. */
  date: LocalDate
  /** Local wall time with offset, e.g. "2026-10-24T22:03:07+05:30". */
  start_time: string
  end_time: string
  /** Google's ExerciseType, e.g. "WALKING". */
  exercise_type: string
  /** Google's display name, e.g. "Walk". */
  name: string
  active_min: number | null
  avg_hr: number | null
  kcal: number | null
  steps: number | null
  distance_m: number | null
  zone_light_min: number | null
  zone_moderate_min: number | null
  zone_vigorous_min: number | null
  zone_peak_min: number | null
  hidden: boolean
  /** 'google_health'. */
  source: string
  fetched_at: string
}

export interface TableRows {
  profile: Profile
  exercise: Exercise
  routine: Routine
  routine_exercise: RoutineExercise
  workout_session: WorkoutSession
  session_exercise: SessionExercise
  session_set: SessionSet
  target: Target
  food_item: FoodItem
  food_unit: FoodUnit
  recipe: Recipe
  recipe_ingredient: RecipeIngredient
  diary_entry: DiaryEntry
  day_log: DayLog
  health_day: HealthDay
  body_measurement: BodyMeasurement
  fitbit_workout: FitbitWorkout
}

export type TableName = keyof TableRows

/** Order matters: parents before children, so pushes satisfy foreign keys. */
export const SYNCED_TABLES: TableName[] = [
  'profile',
  'exercise',
  'routine',
  'routine_exercise',
  'workout_session',
  'session_exercise',
  'session_set',
  'target',
  'food_item',
  'food_unit',
  'recipe',
  'recipe_ingredient',
  'diary_entry',
  'day_log',
  'health_day',
  'body_measurement',
  'fitbit_workout',
]

export interface OutboxEntry {
  seq?: number
  table: TableName
  row_id: string
  queued_at: string
}

/** A change the server refused. Kept out of the outbox so it can't hold up the rest. */
export interface RejectedEntry {
  table: TableName
  row_id: string
  error: string
  rejected_at: string
}

export interface MetaEntry {
  key: string
  value: unknown
}
