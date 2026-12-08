import type { SetType, TrackingType } from '../../db/types'

/** The fields of a set that matter for maths, independent of storage. */
export interface SetValues {
  set_type: SetType
  weight_kg: number | null
  reps: number | null
  duration_seconds: number | null
  distance_km: number | null
  /** Reps in reserve, when the set was rated. Not one of the values copied between sets. */
  rir?: number | null
}

export const isWarmup = (s: Pick<SetValues, 'set_type'>) => s.set_type === 'warmup'

/** True when the set has the values its tracking type needs to count as done. */
export function hasValues(s: SetValues, tracking: TrackingType): boolean {
  switch (tracking) {
    case 'weight_reps':
      return s.weight_kg !== null && s.reps !== null
    case 'bodyweight':
      return s.reps !== null
    case 'cardio':
      return s.duration_seconds !== null || s.distance_km !== null
  }
}

/** Copies just the logged values, e.g. to fill a row from last time or the set above. */
export function valuesOf(s: SetValues): Omit<SetValues, 'set_type'> {
  return {
    weight_kg: s.weight_kg,
    reps: s.reps,
    duration_seconds: s.duration_seconds,
    distance_km: s.distance_km,
  }
}
