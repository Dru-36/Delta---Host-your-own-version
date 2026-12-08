import type { TrackingType } from '../../db/types'
import { isWarmup, type SetValues } from './sets'

/**
 * kg × reps for one set. Bodyweight sets count only added load (assisted sets count zero),
 * since body mass isn't recorded per session. Cardio has no volume.
 */
export function setVolume(s: SetValues, tracking: TrackingType): number {
  if (isWarmup(s) || s.reps === null || s.weight_kg === null) return 0
  if (tracking === 'cardio') return 0
  return Math.max(0, s.weight_kg) * s.reps
}

export function totalVolume(sets: { set: SetValues; tracking: TrackingType }[]): number {
  return sets.reduce((sum, { set, tracking }) => sum + setVolume(set, tracking), 0)
}

/** Completed working sets, the unit for "sets per muscle group". */
export function workingSetCount(sets: SetValues[]): number {
  return sets.filter((s) => !isWarmup(s)).length
}
