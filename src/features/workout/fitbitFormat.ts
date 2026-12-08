import type { FitbitWorkout } from '../../db/types'
import { FITBIT_WORKOUT } from '../../domain/health/fitbitWorkouts'

/** Whole minutes a Fitbit workout lasted: its active minutes, else end − start. */
export function workoutMinutes(w: Pick<FitbitWorkout, 'active_min' | 'start_time' | 'end_time'>): number {
  return Math.round(w.active_min ?? (Date.parse(w.end_time) - Date.parse(w.start_time)) / 60_000)
}

export const countsTowardStreak = (w: Pick<FitbitWorkout, 'active_min' | 'start_time' | 'end_time'>) => workoutMinutes(w) >= FITBIT_WORKOUT.streakMinutes

/** "07:10", the local wall time in the row's own offset ("2026-10-28T07:10:00+01:00"). */
export const startClock = (w: Pick<FitbitWorkout, 'start_time'>) => w.start_time.slice(11, 16)

/** Minutes in the zones above light, the part of a workout Fitbit counts as zone time. */
export function zoneMinutes(w: Pick<FitbitWorkout, 'zone_moderate_min' | 'zone_vigorous_min' | 'zone_peak_min'>): number | null {
  const z = [w.zone_moderate_min, w.zone_vigorous_min, w.zone_peak_min]
  return z.every((m) => m == null) ? null : z.reduce<number>((n, m) => n + (m ?? 0), 0)
}

export const fitbitPath = (id: string) => `/workout/fitbit/${id}`

export const num = (n: number | null, unit = '') => (n == null ? '–' : `${Math.round(n).toLocaleString()}${unit}`)
