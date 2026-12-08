// One entry point for the health screens: scoreDay() gives Today and the detail screens everything
// they show for a date; scoreTrend() gives the 30-day charts. Pure and deterministic: the same rows
// always give the same scores, and nothing is stored.
import { allBaselines, type BaselineState, type SignalKey } from './baselines'
import { coachLine } from './coach'
import { SLEEP, STRAIN_TARGET, PLANNER } from './config'
import { ageOn, byDate, mean, priorDays, shiftDate, wallClockMinutes } from './days'
import { fitnessLevel, type FitnessLevelResult } from './fitnessLevel'
import { healthMonitor, type HealthMonitorResult } from './healthMonitor'
import { healthspan, type HealthspanResult } from './healthspan'
import { recovery, recoverySkinTemp, type RecoveryResult } from './recovery'
import {
  sleepDebtMin,
  sleepNeedHours,
  sleepNight,
  sleepPerformance,
  sleepStages,
  type SleepNight,
  type SleepPerformance,
  type SleepStages,
} from './sleep'
import { sleepPlan, type SleepPlan, type WakeNight } from './sleepPlanner'
import { regularityFor, sriConsistency, type Regularity } from './sleepRegularity'
import { dayStrain, type ZoneMinutes } from './strain'
import { strainTarget, type StrainTarget } from './strainTarget'
import type { HealthContext, HealthDayInput, HealthProfile } from './types'

export type { HealthContext, HealthDayInput, HealthProfile, Sex, WeightEntry } from './types'
export type { RecoveryResult, RecoveryBand, RecoveryDriver, RecoveryTerm } from './recovery'
export type { StrainTarget } from './strainTarget'
export type { HealthMonitorResult, VitalReading, VitalStatus } from './healthMonitor'
export type { FitnessLevelResult, FitnessCategory } from './fitnessLevel'
export type { HealthspanResult, HealthspanContribution } from './healthspan'
export type { SleepPlan, BedtimePlan } from './sleepPlanner'
export type { PulseAgeAt, PulseAgeWeek, PulseAgeStatus, PaceOfAging } from './pulseAgeWeeks'
export { PULSE_AGE, mondayOfDate, paceOfAging, pulseAgeAt, weeklyPulseAge } from './pulseAgeWeeks'
export type { Regularity } from './sleepRegularity'
export type { SleepNight, SleepPerformance, SleepStages } from './sleep'
export type { ZoneMinutes } from './strain'
export { recoveryBand } from './recovery'
export { clockLabel } from './sleepPlanner'

export interface SleepScores {
  /** Last night, or null without minutes asleep. */
  night: SleepNight | null
  /** The dial: 0–100, or null without a night. */
  performance: SleepPerformance | null
  stages: SleepStages | null
  /** 0–100, or null. */
  efficiencyPct: number | null
  needHours: number
  debtMin: number
  regularity: Regularity | null
}

export interface StrainScores {
  /** Today's strain 0–21, or null without zone data. */
  value: number | null
  /** Linear load (zone TRIMP). */
  trimp: number | null
  zones: ZoneMinutes | null
  target: StrainTarget
  /** Mean strain over the prior 28 days, 0–21, or null. */
  mean28: number | null
}

export interface HealthScores {
  date: string
  recovery: RecoveryResult
  sleep: SleepScores
  strain: StrainScores
  planner: SleepPlan
  healthMonitor: HealthMonitorResult
  fitness: FitnessLevelResult
  pulseAge: HealthspanResult
  /** One sentence for Today. */
  coach: string
  /** Each signal's baseline as of this morning, for the detail screens. */
  baselines: Record<SignalKey, BaselineState>
}

interface Core {
  tonight: HealthDayInput | null
  baselines: Record<SignalKey, BaselineState>
  recovery: RecoveryResult
  sleep: SleepScores
  strain: StrainScores
}

function core(map: Map<string, HealthDayInput>, date: string, profile: HealthProfile): Core {
  const tonight = map.get(date) ?? null
  const age = ageOn(profile.date_of_birth, date)
  const baselines = allBaselines(map, date)

  const prior = priorDays(map, date, Math.max(SLEEP.needWindowNights, SLEEP.debtWindowNights))
  const priorNights = prior.map(sleepNight)
  const own = profile.sleep_need_hours
  const needHours =
    own != null && own >= 5 && own <= 12
      ? own
      : sleepNeedHours(
          priorNights.slice(-SLEEP.needWindowNights).flatMap((n) => (n ? [n.asleepMin / 60] : [])),
          age,
        )
  const regularity = regularityFor(map, date)
  const night = sleepNight(tonight)
  const performance = night ? sleepPerformance(night, needHours, sriConsistency(regularity)) : null
  const sleep: SleepScores = {
    night,
    performance,
    stages: night ? sleepStages(night) : null,
    efficiencyPct: night?.efficiency != null ? night.efficiency * 100 : null,
    needHours,
    debtMin: sleepDebtMin(
      [...priorNights.map((n) => n?.asleepMin ?? null), night?.asleepMin ?? null],
      needHours,
    ),
    regularity,
  }

  const rec = recovery(
    {
      hrvMs: tonight?.hrv_ms ?? null,
      restingHr: tonight?.resting_hr ?? null,
      breathing: tonight?.breathing_rate ?? null,
      sleepPerformance: performance?.score ?? null,
      skinTemp: recoverySkinTemp(tonight, baselines.skinTemp),
    },
    baselines,
  )

  const today = dayStrain(tonight)
  const priorStrain = priorDays(map, date, STRAIN_TARGET.windowDays).map(dayStrain)
  const strain: StrainScores = {
    value: today?.strain ?? null,
    trimp: today?.trimp ?? null,
    zones: today?.zones ?? null,
    target: strainTarget(
      priorStrain.map((s) => s?.strain ?? null),
      rec.status === 'scored' ? rec.band : null,
      priorStrain.map((s) => s?.trimp ?? null),
    ),
    mean28: mean(priorStrain.flatMap((s) => (s ? [s.strain] : []))),
  }
  return { tonight, baselines, recovery: rec, sleep, strain }
}

/**
 * Everything the health screens show for `date` (the night ending that morning and the day itself).
 * @param days health_day rows, any order; rows after `date` are ignored.
 * @param context extras Protocol has and Google doesn't (logged strength minutes, for Pulse Age).
 */
export function scoreDay(
  days: readonly HealthDayInput[],
  date: string,
  profile: HealthProfile,
  context: HealthContext = {},
): HealthScores {
  const upTo = days.filter((d) => d.date <= date)
  const map = byDate(upTo)
  const c = core(map, date, profile)

  // Tonight's plan: the last 14 nights including this morning's, waking tomorrow.
  const nights: WakeNight[] = [
    ...priorDays(map, date, PLANNER.windowNights - 1),
    c.tonight,
  ].flatMap((d) => {
    const end = wallClockMinutes(d?.sleep_end ?? null)
    if (!d || end == null) return []
    return [
      {
        date: d.date,
        wakeMin: ((end % 1440) + 1440) % 1440,
        efficiency: sleepNight(d)?.efficiency ?? null,
      },
    ]
  })
  const planner = sleepPlan({
    needHours: c.sleep.needHours,
    strain: c.strain.value,
    meanStrain28: c.strain.mean28,
    debtMin: c.sleep.debtMin,
    nights,
    wakeDate: shiftDate(date, 1),
  })

  return {
    date,
    recovery: c.recovery,
    sleep: c.sleep,
    strain: c.strain,
    planner,
    healthMonitor: healthMonitor(c.tonight, c.baselines),
    fitness: fitnessLevel(upTo, date, profile),
    pulseAge: healthspan(upTo, date, profile, context),
    coach: coachLine(c.recovery, c.strain.target, c.strain.value),
    baselines: c.baselines,
  }
}

export interface TrendPoint {
  date: string
  /** 0–100, or null while calibrating or without HRV. */
  recovery: number | null
  /** 0–100, or null without a night. */
  sleep: number | null
  /** 0–21, or null without zone data. */
  strain: number | null
}

/** The three dials for each of the `n` days ending on `endDate`, oldest first. */
export function scoreTrend(
  days: readonly HealthDayInput[],
  endDate: string,
  n: number,
  profile: HealthProfile,
): TrendPoint[] {
  const map = byDate(days.filter((d) => d.date <= endDate))
  const out: TrendPoint[] = []
  for (let i = n - 1; i >= 0; i--) {
    const date = shiftDate(endDate, -i)
    const c = core(map, date, profile)
    out.push({
      date,
      recovery: c.recovery.status === 'scored' ? c.recovery.score : null,
      sleep: c.sleep.performance?.score ?? null,
      strain: c.strain.value,
    })
  }
  return out
}
