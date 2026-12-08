import { v5 as uuidv5 } from 'uuid'
import { db } from '../../db/db'
import { repo } from '../../db/repo'
import { MEASUREMENT_SITES, type BodyMeasurement, type Goal, type MacroOverride, type MeasurementSite, type Profile, type Target, type TargetMode, type TargetSource } from '../../db/types'
import {
  goalTarget,
  macrosFor,
  maintenanceOf,
  restingEnergy,
  trendSeries,
  type BodyFacts,
  type CheckInInputs,
  type MacroTargets,
  type WeighIn,
} from '../../domain/body/maintenance'
import { mergeScaleWeighIns, type MergedWeighIn } from '../../domain/body/weighIns'
import { fitbitTrainedDates, matchWorkouts } from '../../domain/health/fitbitWorkouts'
import { GOAL, STREAK } from '../../domain/config'
import { toLocalDate, type LocalDate } from '../../domain/dates'

import { mondayOf, weekOf } from '../today/rhythm'

const DAY_NAMESPACE = '0f7b1c52-2d5e-4c8a-9b7e-3a6f1e2d4c90'
/** One day_log per date, with the same id on every device. */
export const dayLogId = (date: LocalDate) => uuidv5(`day:${date}`, DAY_NAMESPACE)

// Every body write lives here: profile, weigh-ins, targets and check-ins. Each is one transaction.

const live = <T extends { deleted_at: string | null }>(r: T | undefined): r is T => !!r && r.deleted_at === null

/** One profile row per user, with a fixed id so two devices never create two. */
export const PROFILE_ID = uuidv5('profile', '5d0c7a8e-3b1f-4f6a-8e2d-9c4b7a1e6f30')

export async function getProfile(): Promise<Profile | null> {
  const p = await db.profile.get(PROFILE_ID)
  return live(p) ? p : null
}

export const isOnboarded = (p: Profile | null | undefined) => !!p?.sex && !!p.date_of_birth && !!p.height_cm && !!p.activity_level

type ProfileFields =
  | 'sex'
  | 'date_of_birth'
  | 'height_cm'
  | 'activity_level'
  | 'target_mode'
  | 'macro_override'
  | 'last_check_in'
  | 'goal'
  | 'goal_rate_pct'
  | 'sleep_need_min'
  | 'bar_kg'
  | 'plates_kg'
  | 'steps_goal'

export async function saveProfile(changes: Partial<Pick<Profile, ProfileFields>>) {
  return repo.transact(async () => {
    if (await db.profile.get(PROFILE_ID)) return repo.update('profile', PROFILE_ID, changes)
    return repo.insert('profile', {
      id: PROFILE_ID,
      sex: null,
      date_of_birth: null,
      height_cm: null,
      activity_level: null,
      theme: 'dark',
      target_mode: 'adaptive',
      macro_override: null,
      last_check_in: null,
      goal: 'maintain',
      goal_rate_pct: null,
      ...changes,
    })
  })
}

// ---------- weigh-ins ----------

export class BodyError extends Error {}

/** One weight per day, stored on that day's day_log row; null removes it. */
export async function setWeight(date: LocalDate, kg: number | null) {
  if (kg !== null && !(kg >= 20 && kg <= 400)) throw new BodyError('Enter a weight between 20 and 400 kg.')
  const weight_kg = kg === null ? null : Math.round(kg * 100) / 100
  return repo.transact(async () => {
    const id = dayLogId(date)
    if (await db.day_log.get(id)) return repo.update('day_log', id, { weight_kg })
    return repo.insert('day_log', { id, date, weight_kg, food_complete: false, rest_day: false })
  })
}

/** Marks or unmarks a day as rest, within the week's cap. Rest also lives on day_log. */
export async function setRestDay(date: LocalDate, on: boolean) {
  if (on && date > toLocalDate()) throw new BodyError('You can only rest days that have started.')
  return repo.transact(async () => {
    const id = dayLogId(date)
    const row = await db.day_log.get(id)
    if (on) {
      const week = new Set(weekOf(mondayOf(date)))
      // A rest day you then trained on is a trained day: like the streak, it doesn't use the cap.
      const sessions = (await db.workout_session.toArray()).filter((s) => live(s) && s.finished_at !== null)
      for (const s of sessions) week.delete(toLocalDate(new Date(s.started_at)))
      const workouts = (await db.fitbit_workout.toArray()).filter(live)
      for (const d of fitbitTrainedDates(workouts, matchWorkouts(workouts, sessions))) week.delete(d)
      const used = (await db.day_log.toArray()).filter((d) => live(d) && d.rest_day && d.date !== date && week.has(d.date)).length
      if (used >= STREAK.restPerWeek) throw new BodyError(`${STREAK.restPerWeek} rest days used this week.`)
    }
    if (row) return repo.update('day_log', id, { rest_day: on })
    return repo.insert('day_log', { id, date, weight_kg: null, food_complete: false, rest_day: on })
  })
}

// ---------- measurements ----------

const MEASURE_NAMESPACE = '8a3e5f21-6c4b-4d7e-9f10-2b5c8d7e3a41'
/** One row per site per date, with the same id on every device, so Undo restores the same row. */
export const measurementId = (date: LocalDate, site: MeasurementSite) => uuidv5(`measure:${date}:${site}`, MEASURE_NAMESPACE)

export type MeasurementValues = Partial<Record<MeasurementSite, number | null>>

/**
 * Saves the sites given for a date: a number sets it (to one decimal), null removes it, and sites
 * not given are left alone. Returns what each changed site held before, for Undo.
 */
export async function saveMeasurements(date: LocalDate, values: MeasurementValues): Promise<MeasurementValues> {
  for (const [site, cm] of Object.entries(values) as [MeasurementSite, number | null][])
    if (!MEASUREMENT_SITES.includes(site) || (cm !== null && !(cm >= 10 && cm <= 250))) throw new BodyError('Enter measurements between 10 and 250 cm.')
  return repo.transact(async () => {
    const before: MeasurementValues = {}
    for (const [site, raw] of Object.entries(values) as [MeasurementSite, number | null][]) {
      const id = measurementId(date, site)
      const row = await db.body_measurement.get(id)
      const was = live(row) ? row.cm : null
      const cm = raw === null ? null : Math.round(raw * 10) / 10
      if (cm === was) continue
      before[site] = was
      if (cm === null) await repo.softDelete('body_measurement', id)
      else if (!row) await repo.insert('body_measurement', { id, date, site, cm })
      else {
        if (row.deleted_at) await repo.restore('body_measurement', id)
        await repo.update('body_measurement', id, { cm })
      }
    }
    return before
  })
}

export async function loadMeasurements(): Promise<BodyMeasurement[]> {
  return (await db.body_measurement.toArray()).filter(live).sort((a, b) => a.date.localeCompare(b.date))
}

/** Weigh-ins typed in Delta, with a Fitbit-linked scale's readings on the days without one; oldest first. */
export async function loadWeighIns(): Promise<MergedWeighIn[]> {
  const typed: WeighIn[] = (await db.day_log.toArray())
    .filter((d) => live(d) && d.weight_kg !== null)
    .map((d) => ({ date: d.date, kg: d.weight_kg! }))
  const scale = (await db.health_day.toArray())
    .filter((d) => live(d) && d.scale_weight_kg != null)
    .map((d) => ({ date: d.date, kg: d.scale_weight_kg }))
  return mergeScaleWeighIns(typed, scale)
}

/** Today's trend weight (or null before the first weigh-in), which macro targets are based on. */
export async function currentTrendWeight(today = toLocalDate()): Promise<number | null> {
  return trendSeries(await loadWeighIns(), today).at(-1)?.trend ?? null
}

// ---------- targets ----------

/** The target in force today (the latest effective on or before it). */
export async function currentTarget(today = toLocalDate()): Promise<Target | null> {
  const rows = (await db.target.where('effective_date').belowOrEqual(today).toArray()).filter(live)
  rows.sort((a, b) => b.effective_date.localeCompare(a.effective_date) || b.created_at.localeCompare(a.created_at))
  return rows[0] ?? null
}

/**
 * Sets the target from today, with the maintenance estimate behind it. A second change on the
 * same day replaces that day's row, so history keeps one per day.
 */
export async function setTarget(
  kcal: number,
  macros: MacroTargets,
  source: TargetSource,
  inputs: Record<string, unknown> | null,
  maintenance: number | null = kcal,
) {
  const today = toLocalDate()
  return repo.transact(async () => {
    const existing = (await db.target.where('effective_date').equals(today).toArray()).find(live)
    const fields = { kcal, maintenance_kcal: maintenance, ...macros, source, inputs }
    if (existing) return repo.update('target', existing.id, fields)
    return repo.insert('target', { effective_date: today, ...fields })
  })
}

const goalOf = (p: Profile | null | undefined): Goal => p?.goal ?? 'maintain'

/** The lowest target a cut may set: resting energy when the profile allows, else the minimum. */
function targetFloor(p: Profile | null, weightKg: number | null): number {
  const resting =
    p?.sex && p.date_of_birth && p.height_cm && weightKg
      ? restingEnergy({ sex: p.sex, dateOfBirth: p.date_of_birth, heightCm: p.height_cm, weightKg }, toLocalDate())
      : 0
  return Math.max(GOAL.minTargetKcal, resting)
}

/** Macros for a calorie target from today's trend weight, the goal and any override. */
export async function macrosForTarget(kcal: number, override?: MacroOverride | null): Promise<MacroTargets> {
  const p = await getProfile()
  return macrosFor(kcal, await currentTrendWeight(), override === undefined ? p?.macro_override : override, goalOf(p))
}

/** The calorie target and macros a maintenance estimate gives under the current goal. */
export async function targetFromMaintenance(maintenance: number): Promise<{ kcal: number; macros: MacroTargets }> {
  const p = await getProfile()
  const weightKg = await currentTrendWeight()
  const kcal = goalTarget({ maintenance, goal: goalOf(p), ratePct: p?.goal_rate_pct, weightKg, floor: targetFloor(p, weightKg) })
  return { kcal, macros: macrosFor(kcal, weightKg, p?.macro_override, goalOf(p)) }
}

/**
 * Onboarding. `kcal` is the maintenance estimate as confirmed; with a cut or gain the target is
 * worked out from it (and `macros` recomputed), otherwise the target is `kcal` and `macros`.
 */
export async function completeOnboarding(a: {
  facts: BodyFacts
  kcal: number
  macros: MacroTargets
  override: MacroOverride | null
  goal?: Goal
  ratePct?: number | null
}) {
  const today = toLocalDate()
  const goal = a.goal ?? 'maintain'
  return repo.transact(async () => {
    await saveProfile({
      sex: a.facts.sex,
      date_of_birth: a.facts.dateOfBirth,
      height_cm: a.facts.heightCm,
      activity_level: a.facts.activity,
      target_mode: 'adaptive',
      macro_override: a.override,
      last_check_in: today,
      goal,
      goal_rate_pct: goal === 'maintain' ? null : (a.ratePct ?? null),
    })
    await setWeight(today, a.facts.weightKg)
    const target = goal === 'maintain' ? { kcal: a.kcal, macros: a.macros } : await targetFromMaintenance(a.kcal)
    await setTarget(
      target.kcal,
      target.macros,
      'formula',
      {
        sex: a.facts.sex,
        weightKg: a.facts.weightKg,
        heightCm: a.facts.heightCm,
        dateOfBirth: a.facts.dateOfBirth,
        activity: a.facts.activity,
      },
      a.kcal,
    )
  })
}

/**
 * A target typed in Settings. Switches to manual mode, which pauses weekly proposals. To
 * maintain, the number typed is your maintenance; on a cut or gain it's what you eat, and the
 * maintenance estimate carries on underneath it.
 */
export async function setManualCalorieTarget(kcal: number) {
  return repo.transact(async () => {
    const [p, t] = [await getProfile(), await currentTarget()]
    await saveProfile({ target_mode: 'manual' })
    const maintenance = goalOf(p) === 'maintain' ? kcal : t ? maintenanceOf(t) : null
    await setTarget(kcal, await macrosForTarget(kcal), 'manual', null, maintenance)
  })
}

/** Back to automatic: a check-in becomes due straight away. */
export async function setTargetMode(mode: TargetMode) {
  return saveProfile(mode === 'adaptive' ? { target_mode: mode, last_check_in: null } : { target_mode: mode })
}

/** Custom protein and fat (or null for the defaults); today's target macros follow at once. */
export async function setMacroOverride(override: MacroOverride | null) {
  return repo.transact(async () => {
    await saveProfile({ macro_override: override })
    const t = await currentTarget()
    // Same calories and source; an older row's check-in data stays on that row, not copied to today's.
    if (t) await setTarget(t.kcal, await macrosForTarget(t.kcal, override), t.source, t.effective_date === toLocalDate() ? t.inputs : null, t.maintenance_kcal ?? t.kcal)
  })
}

/**
 * Maintain, cut or gain at a weekly rate. In automatic mode today's target follows at once from
 * the current maintenance estimate; in manual mode the calories stay and only the macros follow.
 */
export async function setGoal(goal: Goal, ratePct: number | null) {
  return repo.transact(async () => {
    await saveProfile({ goal, goal_rate_pct: goal === 'maintain' ? null : ratePct })
    const [p, t] = [await getProfile(), await currentTarget()]
    if (!t) return
    const maintenance = maintenanceOf(t)
    if (p?.target_mode === 'manual') return setTarget(t.kcal, await macrosForTarget(t.kcal), 'manual', null, t.maintenance_kcal ?? null)
    const next = await targetFromMaintenance(maintenance)
    return setTarget(next.kcal, next.macros, t.source, t.effective_date === toLocalDate() ? t.inputs : null, maintenance)
  })
}

/**
 * Accept: the proposed maintenance is adopted and the target follows from it under the goal
 * (source adaptive, with the data behind it). Either way the check-in is done.
 */
export async function answerCheckIn(accept: { proposed: number; inputs: CheckInInputs } | null) {
  return repo.transact(async () => {
    if (accept) {
      const next = await targetFromMaintenance(accept.proposed)
      await setTarget(next.kcal, next.macros, 'adaptive', { ...accept.inputs, proposed: accept.proposed }, accept.proposed)
    }
    await saveProfile({ last_check_in: toLocalDate() })
  })
}
