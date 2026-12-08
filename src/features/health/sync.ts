import { v5 as uuidv5 } from 'uuid'
import type { FitbitWorkoutData, HealthDayData, MealKcal, SleepTimeline } from '../../../worker/healthMap'
import { ownerEmail, supabase } from '../../auth/supabase'
import { db } from '../../db/db'
import { repo } from '../../db/repo'
import type { BaseRow, FitbitWorkout, HealthDay } from '../../db/types'
import { addDays, toLocalDate, type LocalDate } from '../../domain/dates'

// Pulls Google Health (Fitbit) daily data through the Worker into health_day rows, and the
// workouts Fitbit recorded into fitbit_workout rows, which then sync like everything else. Runs when the app opens, when it comes back to the foreground (at
// most hourly after a good run, at once after a failed one) and on Refresh. The last result is
// kept in meta for the "Updated" line.

export const HEALTH_SYNC = {
  /** How far back the first run reaches, and the most one request may cover. */
  maxDays: 30,
  /** Fitbit data lands late (sleep syncs after waking, steps all day), so these are always refetched. */
  refetchDays: 3,
  /** After a good run, foreground runs wait this long. A failed run doesn't wait. */
  minIntervalMs: 60 * 60 * 1000,
  /**
   * Days per request. A request costs the Worker one Google call per data type (more when pages
   * run on), 250 ms apart, so ~8 s whatever its length: smaller pieces lose less when the app is
   * closed mid-fetch, larger ones make fewer calls. Normal runs (the last 3 days) are one piece.
   */
  chunkDays: 10,
} as const

export const SOURCE = 'google_health'
export const HEALTH_STATUS_KEY = 'healthSync'

/**
 * Bumped when the Worker starts sending something new for days already stored, so each device
 * refetches the whole 30-day window once. 2: phase 2 (energy, food log, scale, workouts).
 */
export const HEALTH_REFILL = { key: 'healthRefill', version: 2 } as const

/** Where a refill has got to: done for `version`, or still to fetch from `next`. */
type RefillState = { version: number; next?: LocalDate }

const HEALTH_NAMESPACE = '476fab74-902d-4241-bc82-9f8474ab955f'
/** One health_day per date, with the same id on every device (the server keys on user and id). */
export const healthDayId = (date: LocalDate) => uuidv5(`health:${date}`, HEALTH_NAMESPACE)

const WORKOUT_NAMESPACE = '5c020e4b-221a-40a8-90b4-8171998d6165'
/** One fitbit_workout per Google data point, with the same id on every device. */
export const fitbitWorkoutId = (name: string) => uuidv5(`fitbit:${name}`, WORKOUT_NAMESPACE)

/** The data columns, which the Worker's day objects carry (checked in sync.test.ts). */
export type HealthDayFields = Omit<HealthDay, keyof BaseRow | 'source' | 'fetched_at'>

/**
 * The dates to ask for, [from, to): everything after the newest stored date, always including
 * the last few days, through today, and never more than 30 days.
 */
export function missingRange(latest: LocalDate | null, today: LocalDate): { from: LocalDate; to: LocalDate } {
  const to = addDays(today, 1)
  const earliest = addDays(to, -HEALTH_SYNC.maxDays)
  let from = latest ? addDays(latest, 1) : earliest
  const refetch = addDays(today, 1 - HEALTH_SYNC.refetchDays)
  if (refetch < from) from = refetch
  if (from < earliest) from = earliest
  return { from, to }
}

export async function latestHealthDate(): Promise<LocalDate | null> {
  const last = await db.health_day
    .orderBy('date')
    .reverse()
    .filter((r) => r.deleted_at === null)
    .first()
  return last?.date ?? null
}

type DataKey = Exclude<keyof HealthDayFields, 'date'>
// Every data column, listed once; the Record type makes the compiler insist on all of them.
const DATA_KEYS = Object.keys({
  sleep_start: 1,
  sleep_end: 1,
  sleep_minutes_asleep: 1,
  sleep_minutes_awake: 1,
  sleep_minutes_in_period: 1,
  sleep_deep_minutes: 1,
  sleep_light_minutes: 1,
  sleep_rem_minutes: 1,
  sleep_awake_minutes: 1,
  sleep_efficiency_pct: 1,
  hrv_ms: 1,
  hrv_deep_ms: 1,
  resting_hr: 1,
  breathing_rate: 1,
  spo2_pct: 1,
  skin_temp_c: 1,
  skin_temp_baseline_c: 1,
  skin_temp_sd_c: 1,
  zone_light_min: 1,
  zone_moderate_min: 1,
  zone_vigorous_min: 1,
  zone_peak_min: 1,
  steps: 1,
  active_zone_minutes: 1,
  vo2_max: 1,
  sleep_timeline: 1,
  calories_total: 1,
  calories_active: 1,
  calories_in: 1,
  protein_g: 1,
  carb_g: 1,
  fat_g: 1,
  meals: 1,
  scale_weight_kg: 1,
  body_fat_pct: 1,
} satisfies Record<DataKey, 1>) as DataKey[]

/** A timeline as the Worker builds it; anything else is dropped rather than stored. */
function isTimeline(v: unknown): v is SleepTimeline {
  const t = v as SleepTimeline | null
  return !!t && typeof t === 'object' && t.v === 1 && Array.isArray(t.stages) && t.stages.length > 0 && Array.isArray(t.stirs) && Array.isArray(t.out)
}

/** Kcal by meal as the Worker builds it: four finite numbers. */
function isMeals(v: unknown): v is MealKcal {
  const m = v as MealKcal | null
  return !!m && typeof m === 'object' && (['breakfast', 'lunch', 'dinner', 'snacks'] as const).every((k) => typeof m[k] === 'number' && Number.isFinite(m[k]))
}

/** The value a day sends for a column: a number, string, timeline or meals of the right type, else null. */
function valueOf(day: HealthDayData, k: DataKey): number | string | SleepTimeline | MealKcal | null {
  const v = (day as unknown as Record<string, unknown>)[k]
  if (k === 'sleep_start' || k === 'sleep_end') return typeof v === 'string' ? v : null
  if (k === 'sleep_timeline') return isTimeline(v) ? v : null
  if (k === 'meals') return isMeals(v) ? v : null
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

const same = (a: unknown, b: unknown) => a === b || (typeof a === 'object' && JSON.stringify(a) === JSON.stringify(b))

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/**
 * Inserts or updates one row per day. A value Google no longer sends (null) never erases a
 * stored one, so a type that failed this time can't blank good data. Rows whose data didn't
 * change aren't written, so hourly refetches don't churn the outbox. Returns rows written.
 */
export async function saveHealthDays(days: HealthDayData[], fetchedAt: string): Promise<number> {
  if (days.length === 0) return 0
  return repo.transact(async () => {
    let written = 0
    for (const day of days) {
      if (typeof day.date !== 'string' || !DATE_RE.test(day.date)) continue
      const id = healthDayId(day.date)
      const existing = await db.health_day.get(id)
      if (!existing) {
        const fields = {} as Record<string, unknown>
        for (const k of DATA_KEYS) fields[k] = valueOf(day, k)
        await repo.insert('health_day', { ...(fields as HealthDayFields), id, date: day.date, source: SOURCE, fetched_at: fetchedAt })
        written++
        continue
      }
      const changes: Record<string, unknown> = {}
      for (const k of DATA_KEYS) {
        const v = valueOf(day, k)
        if (v !== null && !same(v, existing[k])) changes[k] = v
      }
      if (Object.keys(changes).length === 0) continue
      await repo.update('health_day', id, { ...(changes as Partial<HealthDayFields>), source: SOURCE, fetched_at: fetchedAt })
      written++
    }
    return written
  })
}

/** The columns a refetch may write; `hidden` is yours and never among them. */
export type FitbitWorkoutFields = Omit<FitbitWorkout, keyof BaseRow | 'hidden' | 'source' | 'fetched_at'>

const WORKOUT_TEXT = ['date', 'start_time', 'end_time', 'exercise_type', 'name'] as const
const WORKOUT_NUMBERS = [
  'active_min',
  'avg_hr',
  'kcal',
  'steps',
  'distance_m',
  'zone_light_min',
  'zone_moderate_min',
  'zone_vigorous_min',
  'zone_peak_min',
] as const satisfies readonly (keyof FitbitWorkoutFields)[]

/** A workout's columns as the Worker sent them, or null when it's malformed. Google's display name is the row's name. */
function workoutFields(w: FitbitWorkoutData): FitbitWorkoutFields | null {
  const text = { date: w.date, start_time: w.start_time, end_time: w.end_time, exercise_type: w.exercise_type, name: w.display_name }
  if (!WORKOUT_TEXT.every((k) => typeof text[k] === 'string' && text[k] !== '') || !DATE_RE.test(text.date)) return null
  const fields = { ...text } as Record<string, unknown>
  for (const k of WORKOUT_NUMBERS) {
    const v = (w as unknown as Record<string, unknown>)[k]
    fields[k] = typeof v === 'number' && Number.isFinite(v) ? v : null
  }
  return fields as FitbitWorkoutFields
}

/**
 * Inserts or updates one row per workout. A refetch writes only the data columns that changed and
 * never touches `hidden` or `deleted_at`, so hiding or deleting one sticks. A workout Google no
 * longer sends is left as it is. Returns rows written.
 */
export async function saveFitbitWorkouts(workouts: FitbitWorkoutData[], fetchedAt: string): Promise<number> {
  if (workouts.length === 0) return 0
  return repo.transact(async () => {
    let written = 0
    for (const w of workouts) {
      const fields = typeof w?.name === 'string' && w.name ? workoutFields(w) : null
      if (!fields) continue
      const id = fitbitWorkoutId(w.name)
      const existing = await db.fitbit_workout.get(id)
      if (!existing) {
        await repo.insert('fitbit_workout', { ...fields, id, hidden: false, source: SOURCE, fetched_at: fetchedAt })
        written++
        continue
      }
      const changes: Partial<FitbitWorkoutFields> = {}
      for (const [k, v] of Object.entries(fields) as [keyof FitbitWorkoutFields, unknown][]) {
        if (v !== existing[k]) (changes as Record<string, unknown>)[k] = v
      }
      if (Object.keys(changes).length === 0) continue
      await repo.update('fitbit_workout', id, { ...changes, source: SOURCE, fetched_at: fetchedAt })
      written++
    }
    return written
  })
}

/**
 * [from, to) cut into pieces of at most `size` days, oldest first. Each piece is fetched and
 * saved before the next, so a run cut short keeps what it got, and the next run's missingRange
 * starts after the newest saved day.
 */
export function chunkRange(from: LocalDate, to: LocalDate, size = HEALTH_SYNC.chunkDays): { from: LocalDate; to: LocalDate }[] {
  const out: { from: LocalDate; to: LocalDate }[] = []
  for (let start = from; start < to; start = addDays(start, size)) {
    const end = addDays(start, size)
    out.push({ from: start, to: end < to ? end : to })
  }
  return out
}

export type HealthSyncResult =
  | { ok: true; from: LocalDate; to: LocalDate; days: number; written: number }
  | { ok: false; error: string }

interface SyncDeps {
  /** The Supabase access token, or null when signed out. */
  getToken: () => Promise<string | null>
  fetchImpl?: typeof fetch
  today?: LocalDate
}

/** One fetch-and-save run. Never throws. */
export async function syncHealthDays({ getToken, fetchImpl = fetch, today = toLocalDate() }: SyncDeps): Promise<HealthSyncResult> {
  let result: HealthSyncResult
  try {
    const token = await getToken()
    if (!token) return { ok: false, error: 'signed_out' }
    // A pending refill reaches back the full window, resuming after the last piece it saved.
    const refill = (await db.meta.get(HEALTH_REFILL.key).catch(() => undefined))?.value as RefillState | undefined
    const refilling = (refill?.version ?? 0) < HEALTH_REFILL.version
    const normal = missingRange(await latestHealthDate(), today)
    const window = missingRange(null, today)
    let from = normal.from
    if (refilling) {
      const resume = refill?.next ?? window.from
      from = resume < window.from ? window.from : resume < normal.from ? resume : normal.from
    }
    const to = normal.to
    let days = 0
    let written = 0
    let error: string | null = null
    for (const piece of chunkRange(from, to)) {
      const res = await fetchImpl(`/api/health/days?${new URLSearchParams(piece)}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(60_000),
      })
      const body = (await res.json().catch(() => ({}))) as { days?: HealthDayData[]; workouts?: FitbitWorkoutData[]; fetchedAt?: string; error?: string }
      if (!res.ok || !Array.isArray(body.days)) {
        error = body.error ?? `http_${res.status}`
        break
      }
      const fetchedAt = body.fetchedAt ?? new Date().toISOString()
      written += await saveHealthDays(body.days, fetchedAt)
      // A Worker from before phase 2 sends no workouts.
      if (Array.isArray(body.workouts)) written += await saveFitbitWorkouts(body.workouts, fetchedAt)
      days += body.days.length
      if (refilling) await db.meta.put({ key: HEALTH_REFILL.key, value: { version: (refill?.version ?? 0), next: piece.to } satisfies RefillState }).catch(() => {})
    }
    if (refilling && !error) await db.meta.put({ key: HEALTH_REFILL.key, value: { version: HEALTH_REFILL.version } satisfies RefillState }).catch(() => {})
    result = error ? { ok: false, error } : { ok: true, from, to, days, written }
  } catch {
    result = { ok: false, error: 'network' }
  }
  // Keep the time of the last good run through failures, so screens can still say how fresh the data is.
  const previous = (await db.meta.get(HEALTH_STATUS_KEY).catch(() => undefined))?.value as { okAt?: string } | undefined
  const at = new Date().toISOString()
  const okAt = result.ok ? at : previous?.okAt
  await db.meta.put({ key: HEALTH_STATUS_KEY, value: { at, ...result, ...(okAt ? { okAt } : {}) } }).catch(() => {})
  return result
}

async function sessionToken(): Promise<string | null> {
  const session = (await supabase?.auth.getSession())?.data.session
  if (!session) return null
  // Only the owner may use the Worker's health endpoints; don't ask for anyone else.
  if (ownerEmail && session.user.email?.toLowerCase() !== ownerEmail) return null
  return session.access_token
}

let started = false
let inFlight: Promise<HealthSyncResult> | null = null
/** When the last run succeeded. A failed or cut-off run doesn't count, so the next foreground retries. */
let lastOk = 0
const listeners = new Set<() => void>()

function setInFlight(p: Promise<HealthSyncResult> | null) {
  inFlight = p
  for (const l of listeners) l()
}

function run(): Promise<HealthSyncResult> {
  if (inFlight) return inFlight
  const p = syncHealthDays({ getToken: sessionToken }).then((result) => {
    if (result.ok) lastOk = Date.now()
    return result
  })
  setInFlight(p)
  void p.finally(() => setInFlight(null))
  return p
}

function runIfDue() {
  if (Date.now() - lastOk >= HEALTH_SYNC.minIntervalMs) void run()
}

/** Fetches now, whatever the interval; joins a run already going. Signed out or local-only resolves to a failure. */
export function refreshHealth(): Promise<HealthSyncResult> {
  if (!supabase) return Promise.resolve({ ok: false, error: 'local_only' })
  return run()
}

/** Whether a fetch is running, for "Updating…" (useSyncExternalStore). */
export function subscribeHealthSync(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export const isHealthSyncing = () => inFlight !== null

/** Called once after sign-in, beside startSync. Does nothing in local-only mode. */
export function startHealthSync() {
  if (started || !supabase) return
  started = true
  void run()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') runIfDue()
  })
}
