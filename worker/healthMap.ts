// Turns Google Health API payloads into one compact object per local date. Pure: no I/O, one
// pass over each payload, so it stays well inside the Worker's 10 ms CPU budget.
//
// What the API sends (checked against real responses):
// - int64 fields arrive as JSON strings ("61"); doubles as numbers.
// - proto3 omits zero and empty fields, so a missing number can mean 0 (see each field).
// - Durations and UTC offsets are seconds strings: "123s", "123.5s", "3600s", "-14400s". A zero
//   offset is omitted entirely.
// - Daily types carry a civil date, which is the date the night ends (it matched the main
//   sleep's local wake date on every day of the spike).
// - dailyRollUp omits days without data, and its civilStartTime is the day it covers.
// - Exercise and food log entries are sessions (an interval with offsets) and file under the
//   local date they start; scale readings file under the local date of their sample time.
import { isTraining } from '../src/domain/health/fitbitWorkouts'

/** One local date's numbers. Field names match the app's `health_day` row. */
export interface HealthDayData {
  date: string
  sleep_start: string | null
  sleep_end: string | null
  sleep_minutes_asleep: number | null
  sleep_minutes_awake: number | null
  sleep_minutes_in_period: number | null
  sleep_deep_minutes: number | null
  sleep_light_minutes: number | null
  sleep_rem_minutes: number | null
  sleep_awake_minutes: number | null
  sleep_efficiency_pct: number | null
  hrv_ms: number | null
  hrv_deep_ms: number | null
  resting_hr: number | null
  breathing_rate: number | null
  spo2_pct: number | null
  skin_temp_c: number | null
  skin_temp_baseline_c: number | null
  skin_temp_sd_c: number | null
  zone_light_min: number | null
  zone_moderate_min: number | null
  zone_vigorous_min: number | null
  zone_peak_min: number | null
  steps: number | null
  active_zone_minutes: number | null
  vo2_max: number | null
  /** The main sleep, stretch by stretch; null when Google sent no stages. */
  sleep_timeline: SleepTimeline | null
  /** Google's total calories burned that day (resting + active), kcal. */
  calories_total: number | null
  /** Google's active energy burned that day (excludes resting), kcal. */
  calories_active: number | null
  /** The Fitbit food log's total for the day, kcal; null when nothing was logged. */
  calories_in: number | null
  protein_g: number | null
  carb_g: number | null
  fat_g: number | null
  /** Food log kcal by meal; null when nothing was logged. */
  meals: MealKcal | null
  /** The day's last reading from a Fitbit-linked scale, kg. */
  scale_weight_kg: number | null
  /** The day's last body-fat reading, %. */
  body_fat_pct: number | null
}

/**
 * Food log kcal by meal. Google's BEFORE_BREAKFAST counts as breakfast; BEFORE_LUNCH, BEFORE_DINNER,
 * AFTER_DINNER, SNACK, ANYTIME and unspecified count as snacks.
 */
export interface MealKcal {
  breakfast: number
  lunch: number
  dinner: number
  snacks: number
}

/**
 * One workout Fitbit recorded, trimmed to what Delta shows. Transport and other non-training types
 * (see NON_TRAINING) are dropped by the Worker, so every one of these is a workout.
 */
export interface FitbitWorkoutData {
  /** Google's data point name, e.g. "users/me/dataTypes/exercise/dataPoints/123"; ids derive from it. */
  name: string
  /** Local date the workout started on. */
  date: string
  /** Local wall time with offset, e.g. "2026-10-24T22:03:07+05:30" (like sleep_start). */
  start_time: string
  end_time: string
  /** Google's ExerciseType, e.g. "WALKING". */
  exercise_type: string
  /** Google's display name, e.g. "Walk". */
  display_name: string
  /** Active duration, minutes (one decimal); falls back to end − start. */
  active_min: number | null
  avg_hr: number | null
  kcal: number | null
  steps: number | null
  distance_m: number | null
  zone_light_min: number | null
  zone_moderate_min: number | null
  zone_vigorous_min: number | null
  zone_peak_min: number | null
}

/** A stretch's stage: Deep, Light, REM, aWake, and for unstaged (classic) nights Asleep and reStless. */
export type StageCode = 'd' | 'l' | 'r' | 'w' | 'a' | 's'

/**
 * A night as Google staged it. Times are minutes from sleep_start, one decimal, so a night is
 * well under 1 KB. Brief stirs are Google's short awakenings, which it keeps out of the stages.
 */
export interface SleepTimeline {
  v: 1
  /** [start, length, stage], in order. */
  stages: [number, number, StageCode][]
  /** [start, length]. */
  stirs: [number, number][]
  /** Out of bed: [start, length]. */
  out: [number, number][]
  /** Google's minutes to fall asleep, when it sent them. */
  fallAsleepMin: number | null
}

// ---------------------------------------------------------------------------------------------
// Raw shapes: only the members read here. Everything is optional because proto3 omits.

type Num = number | string | undefined
export interface CivilDate {
  year?: number
  month?: number
  day?: number
}
interface Interval {
  startTime?: string
  startUtcOffset?: string
  endTime?: string
  endUtcOffset?: string
}
interface Stretch {
  startTime?: string
  endTime?: string
  type?: string
}
export interface SleepPoint {
  sleep?: {
    interval?: Interval
    type?: string
    metadata?: { mainSleep?: boolean; nap?: boolean }
    stages?: Stretch[]
    shortAwakenings?: Stretch[]
    outOfBedSegments?: Stretch[]
    summary?: {
      minutesToFallAsleep?: Num
      minutesInSleepPeriod?: Num
      minutesAsleep?: Num
      minutesAwake?: Num
      stagesSummary?: { type?: string; minutes?: Num }[]
    }
  }
}
export interface DailyPoint {
  dailyHeartRateVariability?: { date?: CivilDate; averageHeartRateVariabilityMilliseconds?: Num; deepSleepRootMeanSquareOfSuccessiveDifferencesMilliseconds?: Num }
  dailyRestingHeartRate?: { date?: CivilDate; beatsPerMinute?: Num }
  dailyRespiratoryRate?: { date?: CivilDate; breathsPerMinute?: Num }
  dailyOxygenSaturation?: { date?: CivilDate; averagePercentage?: Num }
  dailySleepTemperatureDerivations?: { date?: CivilDate; nightlyTemperatureCelsius?: Num; baselineTemperatureCelsius?: Num; relativeNightlyStddev30dCelsius?: Num }
  dailyVo2Max?: { date?: CivilDate } & Record<string, unknown>
}
export interface RollupPoint {
  civilStartTime?: { date?: CivilDate }
  timeInHeartRateZone?: { timeInHeartRateZones?: { heartRateZone?: string; duration?: string }[] }
  steps?: { countSum?: Num }
  activeZoneMinutes?: { sumInFatBurnHeartZone?: Num; sumInCardioHeartZone?: Num; sumInPeakHeartZone?: Num }
  totalCalories?: { kcalSum?: Num } & Record<string, unknown>
  activeEnergyBurned?: { kcalSum?: Num } & Record<string, unknown>
}
export interface ExercisePoint {
  name?: string
  exercise?: {
    interval?: Interval
    exerciseType?: string
    displayName?: string
    activeDuration?: string
    metricsSummary?: {
      caloriesKcal?: Num
      distanceMillimeters?: Num
      steps?: Num
      averageHeartRateBeatsPerMinute?: Num
      heartRateZoneDurations?: { lightTime?: string; moderateTime?: string; vigorousTime?: string; peakTime?: string }
    }
  }
}
export interface NutritionPoint {
  nutritionLog?: {
    interval?: Interval
    energy?: { kcal?: Num }
    totalCarbohydrate?: { grams?: Num }
    totalFat?: { grams?: Num }
    nutrients?: { nutrient?: string; quantity?: { grams?: Num } }[]
    mealType?: string
  }
}
/** When a reading was taken. civilTime is a CivilDateTime; a string form is accepted too. */
interface SampleTime {
  physicalTime?: string
  utcOffset?: string
  civilTime?: { date?: CivilDate } | string
}
export interface WeightPoint {
  weight?: { sampleTime?: SampleTime; weightGrams?: Num }
}
export interface BodyFatPoint {
  bodyFat?: { sampleTime?: SampleTime; percentage?: Num }
}

/** Everything fetched for one range. A type that wasn't fetched is just an empty list. */
export interface HealthPayloads {
  sleep: SleepPoint[]
  daily: DailyPoint[]
  zones: RollupPoint[]
  steps: RollupPoint[]
  azm: RollupPoint[]
  exercise: ExercisePoint[]
  totalCalories: RollupPoint[]
  activeEnergy: RollupPoint[]
  nutrition: NutritionPoint[]
  weight: WeightPoint[]
  bodyFat: BodyFatPoint[]
}

// ---------------------------------------------------------------------------------------------
// Value helpers

/** A number from a JSON number or an int64/double string; null if absent or not a number. */
export function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  return null
}

const int = (v: unknown) => {
  const n = num(v)
  return n === null ? null : Math.round(n)
}

/** Seconds from a protobuf Duration string ("123s", "123.5s", "-14400s"). */
export function seconds(v: unknown): number | null {
  if (typeof v !== 'string') return null
  const m = /^(-?\d+(?:\.\d+)?)s$/.exec(v.trim())
  return m ? Number(m[1]) : null
}

/** A UTC offset in seconds. Accepts "3600s" (what the API sends) and "+01:00". Omitted means 0. */
export function offsetSeconds(v: unknown): number {
  if (v === undefined || v === null || v === '') return 0
  const s = seconds(v)
  if (s !== null) return s
  const m = typeof v === 'string' ? /^([+-])(\d{2}):?(\d{2})$/.exec(v) : null
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 3600 + Number(m[3]) * 60) : 0
}

const pad = (n: number) => String(n).padStart(2, '0')

export function civilDate(d: CivilDate | undefined): string | null {
  if (!d || !d.year || !d.month || !d.day) return null
  return `${d.year}-${pad(d.month)}-${pad(d.day)}`
}

/**
 * An instant as local wall time with its offset, e.g. "2026-01-02T06:30:00+01:00", so the
 * stored string keeps both the moment and the clock time it was where you slept.
 */
export function localIso(time: string | undefined, offset: unknown): { iso: string; date: string } | null {
  const ms = time ? Date.parse(time) : NaN
  if (Number.isNaN(ms)) return null
  const off = offsetSeconds(offset)
  const wall = new Date(ms + off * 1000).toISOString().slice(0, 19)
  const abs = Math.abs(Math.round(off / 60))
  const suffix = `${off < 0 ? '-' : '+'}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  return { iso: wall + suffix, date: wall.slice(0, 10) }
}

const round1 = (n: number) => Math.round(n * 10) / 10

const STAGE_CODE: Record<string, StageCode> = { DEEP: 'd', LIGHT: 'l', REM: 'r', AWAKE: 'w', ASLEEP: 'a', RESTLESS: 's' }
/** Guards against a malformed session: a real night has a few dozen stretches. */
const MAX_STRETCHES = 300

/** Stretches as [start, length] minutes from `startMs`, in order; ones without times or length dropped. */
function stretches(xs: Stretch[] | undefined, startMs: number): { at: number; len: number; type?: string }[] {
  const out: { at: number; len: number; type?: string }[] = []
  for (const x of (xs ?? []).slice(0, MAX_STRETCHES)) {
    const a = x.startTime ? Date.parse(x.startTime) : NaN
    const b = x.endTime ? Date.parse(x.endTime) : NaN
    if (Number.isNaN(a) || Number.isNaN(b) || b <= a) continue
    out.push({ at: round1((a - startMs) / 60_000), len: round1((b - a) / 60_000), type: x.type })
  }
  return out.sort((p, q) => p.at - q.at)
}

/** The session's timeline, or null when it has no stages Delta knows. */
function timelineOf(s: NonNullable<SleepPoint['sleep']>, startMs: number): SleepTimeline | null {
  const stages: SleepTimeline['stages'] = []
  for (const x of stretches(s.stages, startMs)) {
    const code = x.type ? STAGE_CODE[x.type] : undefined
    if (code) stages.push([x.at, x.len, code])
  }
  if (stages.length === 0) return null
  const pair = (x: { at: number; len: number }): [number, number] => [x.at, x.len]
  return {
    v: 1,
    stages,
    stirs: stretches(s.shortAwakenings, startMs).map(pair),
    out: stretches(s.outOfBedSegments, startMs).map(pair),
    fallAsleepMin: s.summary ? int(s.summary.minutesToFallAsleep) : null,
  }
}

// ---------------------------------------------------------------------------------------------
// Mapping

const EMPTY: Omit<HealthDayData, 'date'> = {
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

type Fields = Partial<Omit<HealthDayData, 'date'>>

interface SleepCandidate {
  main: boolean
  length: number
  fields: Fields
}

/** One sleep session's fields, and the local date its night ends on. */
function mapSleep(p: SleepPoint): { date: string; candidate: SleepCandidate } | null {
  const s = p.sleep
  const start = localIso(s?.interval?.startTime, s?.interval?.startUtcOffset)
  const end = localIso(s?.interval?.endTime, s?.interval?.endUtcOffset)
  if (!s || !start || !end) return null
  const sum = s.summary
  // With a summary present, an omitted minute count is a zero that proto3 left out.
  const asleep = sum ? (int(sum.minutesAsleep) ?? 0) : null
  const awake = sum ? (int(sum.minutesAwake) ?? 0) : null
  const inPeriod = sum ? (int(sum.minutesInSleepPeriod) ?? (asleep ?? 0) + (awake ?? 0)) : null

  // Stage minutes only for staged sleep. A classic summary (asleep/restless/awake) leaves them null.
  const stages = sum?.stagesSummary
  const staged = !!stages?.some((x) => x.type === 'DEEP' || x.type === 'LIGHT' || x.type === 'REM')
  const stage = { DEEP: 0, LIGHT: 0, REM: 0, AWAKE: 0 } as Record<string, number>
  if (staged) for (const x of stages!) if (x.type && x.type in stage) stage[x.type]! += int(x.minutes) ?? 0

  const length = inPeriod ?? (Date.parse(s.interval!.endTime!) - Date.parse(s.interval!.startTime!)) / 60_000
  return {
    date: end.date,
    candidate: {
      main: s.metadata?.mainSleep === true,
      length,
      fields: {
        sleep_start: start.iso,
        sleep_end: end.iso,
        sleep_minutes_asleep: asleep,
        sleep_minutes_awake: awake,
        sleep_minutes_in_period: inPeriod,
        sleep_deep_minutes: staged ? stage.DEEP! : null,
        sleep_light_minutes: staged ? stage.LIGHT! : null,
        sleep_rem_minutes: staged ? stage.REM! : null,
        sleep_awake_minutes: staged ? stage.AWAKE! : null,
        sleep_efficiency_pct: asleep !== null && inPeriod ? round1((asleep / inPeriod) * 100) : null,
        sleep_timeline: timelineOf(s, Date.parse(s.interval!.startTime!)),
      },
    },
  }
}

/** Main sleep wins over naps; among equals, the longest. */
const better = (a: SleepCandidate, b: SleepCandidate) => (a.main !== b.main ? a.main : a.length > b.length)

/** The first finite number among a VO2 max point's members (its value path is unobserved). */
function vo2Of(v: DailyPoint['dailyVo2Max']): number | null {
  if (!v) return null
  for (const [k, x] of Object.entries(v)) if (k !== 'date' && /vo2/i.test(k) && num(x) !== null) return num(x)
  return null
}

/**
 * A daily energy rollup's kcal. The JSON name (kcalSum) is inferred from the RPC docs' kcal_sum,
 * not yet seen in a real response, so fall back to the first finite number among its members.
 */
function kcalOf(v: RollupPoint['totalCalories']): number | null {
  if (!v) return null
  const sum = num(v.kcalSum)
  if (sum !== null) return Math.round(sum)
  for (const x of Object.values(v)) if (num(x) !== null) return Math.round(num(x)!)
  return null
}

/** Google's meal types onto Delta's four meals: anything not a main meal is a snack. */
const MEAL_OF: Record<string, keyof MealKcal> = { BREAKFAST: 'breakfast', BEFORE_BREAKFAST: 'breakfast', LUNCH: 'lunch', DINNER: 'dinner' }

interface FoodDay {
  kcal: number
  protein: number
  carb: number
  fat: number
  meals: MealKcal
}

/** A reading's local date and instant (ms; NaN when only the civil time came). */
function sampleOf(t: SampleTime | undefined): { date: string; ms: number } | null {
  const local = localIso(t?.physicalTime, t?.utcOffset)
  if (local) return { date: local.date, ms: Date.parse(t!.physicalTime!) }
  const c = t?.civilTime
  const date = typeof c === 'string' ? (/^\d{4}-\d{2}-\d{2}/.exec(c)?.[0] ?? null) : civilDate(c?.date)
  return date ? { date, ms: NaN } : null
}

/** The last reading per local date: a later instant wins, and one without an instant never beats one with. */
function lastPerDate<T>(xs: { date: string; ms: number; value: T }[]): Map<string, T> {
  const best = new Map<string, { ms: number; value: T }>()
  for (const x of xs) {
    const prev = best.get(x.date)
    if (!prev || Number.isNaN(prev.ms) || x.ms >= prev.ms) best.set(x.date, x)
  }
  return new Map([...best].map(([d, x]) => [d, x.value]))
}

const ZONE_FIELD: Record<string, keyof Fields> = {
  LIGHT: 'zone_light_min',
  MODERATE: 'zone_moderate_min',
  VIGOROUS: 'zone_vigorous_min',
  PEAK: 'zone_peak_min',
}

/**
 * One object per local date in [from, to) that has any data, oldest first. Dates are
 * 'YYYY-MM-DD'; `to` is exclusive.
 */
export function mapHealthDays(p: HealthPayloads, from: string, to: string): HealthDayData[] {
  const days = new Map<string, Fields>()
  const inRange = (d: string | null): d is string => !!d && d >= from && d < to
  /** Sets fields on a date, never replacing a value with null (a second source may lack it). */
  const put = (date: string | null, fields: Fields) => {
    if (!inRange(date)) return
    const day = days.get(date) ?? {}
    for (const [k, v] of Object.entries(fields) as [keyof Fields, unknown][]) {
      if (v !== null && v !== undefined) (day as Record<string, unknown>)[k] = v
    }
    days.set(date, day)
  }

  // Sleep: one session per date, the night's main sleep, on the local date it ended.
  const sleeps = new Map<string, SleepCandidate>()
  for (const point of p.sleep) {
    const m = mapSleep(point)
    if (!m || !inRange(m.date)) continue
    const prev = sleeps.get(m.date)
    if (!prev || better(m.candidate, prev)) sleeps.set(m.date, m.candidate)
  }
  for (const [date, c] of sleeps) put(date, c.fields)

  for (const d of p.daily) {
    if (d.dailyHeartRateVariability) {
      const v = d.dailyHeartRateVariability
      put(civilDate(v.date), {
        hrv_ms: num(v.averageHeartRateVariabilityMilliseconds),
        hrv_deep_ms: num(v.deepSleepRootMeanSquareOfSuccessiveDifferencesMilliseconds),
      })
    } else if (d.dailyRestingHeartRate) {
      put(civilDate(d.dailyRestingHeartRate.date), { resting_hr: int(d.dailyRestingHeartRate.beatsPerMinute) })
    } else if (d.dailyRespiratoryRate) {
      put(civilDate(d.dailyRespiratoryRate.date), { breathing_rate: num(d.dailyRespiratoryRate.breathsPerMinute) })
    } else if (d.dailyOxygenSaturation) {
      put(civilDate(d.dailyOxygenSaturation.date), { spo2_pct: num(d.dailyOxygenSaturation.averagePercentage) })
    } else if (d.dailySleepTemperatureDerivations) {
      const v = d.dailySleepTemperatureDerivations
      put(civilDate(v.date), {
        skin_temp_c: num(v.nightlyTemperatureCelsius),
        skin_temp_baseline_c: num(v.baselineTemperatureCelsius),
        skin_temp_sd_c: num(v.relativeNightlyStddev30dCelsius),
      })
    } else if (d.dailyVo2Max) {
      put(civilDate(d.dailyVo2Max.date), { vo2_max: vo2Of(d.dailyVo2Max) })
    }
  }

  // Rollups: a day that's present has data, so a zone it leaves out is 0 minutes.
  for (const r of p.zones) {
    const z: Fields = { zone_light_min: 0, zone_moderate_min: 0, zone_vigorous_min: 0, zone_peak_min: 0 }
    for (const t of r.timeInHeartRateZone?.timeInHeartRateZones ?? []) {
      const field = t.heartRateZone ? ZONE_FIELD[t.heartRateZone] : undefined
      if (field) (z[field] as number) += (seconds(t.duration) ?? 0) / 60
    }
    for (const k of Object.keys(z) as (keyof Fields)[]) z[k] = round1(z[k] as number) as never
    put(civilDate(r.civilStartTime?.date), z)
  }
  for (const r of p.steps) put(civilDate(r.civilStartTime?.date), { steps: int(r.steps?.countSum) ?? 0 })
  for (const r of p.azm) {
    const a = r.activeZoneMinutes
    // Google's sums are already credited (cardio and peak minutes count double).
    put(civilDate(r.civilStartTime?.date), {
      active_zone_minutes: (int(a?.sumInFatBurnHeartZone) ?? 0) + (int(a?.sumInCardioHeartZone) ?? 0) + (int(a?.sumInPeakHeartZone) ?? 0),
    })
  }
  for (const r of p.totalCalories) put(civilDate(r.civilStartTime?.date), { calories_total: kcalOf(r.totalCalories) })
  for (const r of p.activeEnergy) put(civilDate(r.civilStartTime?.date), { calories_active: kcalOf(r.activeEnergyBurned) })

  // Food log: entries summed per local date. A day without entries keeps nulls, not zeros.
  const food = new Map<string, FoodDay>()
  for (const point of p.nutrition) {
    const n = point.nutritionLog
    const date = localIso(n?.interval?.startTime, n?.interval?.startUtcOffset)?.date
    if (!n || !inRange(date ?? null)) continue
    const f = food.get(date!) ?? { kcal: 0, protein: 0, carb: 0, fat: 0, meals: { breakfast: 0, lunch: 0, dinner: 0, snacks: 0 } }
    const grams = (name: string) => num(n.nutrients?.find((x) => x.nutrient === name)?.quantity?.grams)
    const kcal = num(n.energy?.kcal) ?? 0
    f.kcal += kcal
    f.meals[MEAL_OF[n.mealType ?? ''] ?? 'snacks'] += kcal
    f.protein += grams('PROTEIN') ?? 0
    f.carb += num(n.totalCarbohydrate?.grams) ?? grams('CARBOHYDRATES') ?? 0
    f.fat += num(n.totalFat?.grams) ?? 0
    food.set(date!, f)
  }
  for (const [date, f] of food) {
    const m = f.meals
    put(date, {
      calories_in: Math.round(f.kcal),
      protein_g: round1(f.protein),
      carb_g: round1(f.carb),
      fat_g: round1(f.fat),
      meals: { breakfast: Math.round(m.breakfast), lunch: Math.round(m.lunch), dinner: Math.round(m.dinner), snacks: Math.round(m.snacks) },
    })
  }

  // Scale readings: the day's last one, on the local date it was taken.
  const weights = p.weight.flatMap((x) => {
    const s = sampleOf(x.weight?.sampleTime)
    const g = num(x.weight?.weightGrams)
    // Through hundredths first, so float noise in g / 1000 can't tip a rounding.
    return s && g !== null ? [{ ...s, value: round1(Math.round(g / 10) / 100) }] : []
  })
  for (const [date, kg] of lastPerDate(weights)) put(date, { scale_weight_kg: kg })
  const fats = p.bodyFat.flatMap((x) => {
    const s = sampleOf(x.bodyFat?.sampleTime)
    const pct = num(x.bodyFat?.percentage)
    return s && pct !== null ? [{ ...s, value: round1(pct) }] : []
  })
  for (const [date, pct] of lastPerDate(fats)) put(date, { body_fat_pct: pct })

  return [...days.keys()].sort().map((date) => ({ date, ...EMPTY, ...days.get(date) }))
}

/** Minutes, one decimal, from a Duration string; null when absent. */
const minutesOf = (d: string | undefined) => {
  const s = seconds(d)
  return s === null ? null : round1(s / 60)
}

/**
 * One workout per exercise point that started on a local date in [from, to), oldest first.
 * Non-training types (motorcycle rides and the like) are dropped, and so are points without a
 * name (the id derives from it) or an interval.
 */
export function mapWorkouts(points: ExercisePoint[], from: string, to: string): FitbitWorkoutData[] {
  const out: { ms: number; w: FitbitWorkoutData }[] = []
  for (const p of points) {
    const e = p.exercise
    // proto3 omits an enum's zero value, so a missing type is the unspecified one.
    const type = e?.exerciseType ?? 'EXERCISE_TYPE_UNSPECIFIED'
    const start = localIso(e?.interval?.startTime, e?.interval?.startUtcOffset)
    const end = localIso(e?.interval?.endTime, e?.interval?.endUtcOffset)
    if (!e || !p.name || !start || !end || start.date < from || start.date >= to || !isTraining(type)) continue
    const startMs = Date.parse(e.interval!.startTime!)
    const sum = e.metricsSummary
    // With a summary present, an omitted zone is a zero that proto3 left out.
    const zone = (d: string | undefined) => (sum ? (minutesOf(d) ?? 0) : null)
    const zones = sum?.heartRateZoneDurations
    const mm = num(sum?.distanceMillimeters)
    out.push({
      ms: startMs,
      w: {
        name: p.name,
        date: start.date,
        start_time: start.iso,
        end_time: end.iso,
        exercise_type: type,
        display_name: e.displayName ?? type,
        active_min: minutesOf(e.activeDuration) ?? round1((Date.parse(e.interval!.endTime!) - startMs) / 60_000),
        avg_hr: int(sum?.averageHeartRateBeatsPerMinute),
        kcal: int(sum?.caloriesKcal),
        steps: int(sum?.steps),
        distance_m: mm === null ? null : round1(mm / 1000),
        zone_light_min: zone(zones?.lightTime),
        zone_moderate_min: zone(zones?.moderateTime),
        zone_vigorous_min: zone(zones?.vigorousTime),
        zone_peak_min: zone(zones?.peakTime),
      },
    })
  }
  return out.sort((a, b) => a.ms - b.ms).map((x) => x.w)
}
