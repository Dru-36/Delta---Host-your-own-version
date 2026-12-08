import { EFFORT } from '../config'
import { isWarmup, type SetValues } from './sets'

/** A set's effort, when it was rated. */
type Rated = Pick<SetValues, 'set_type'> & { rir?: number | null }

/** The top option means "that many or more" left. */
const TOP = Math.max(...EFFORT.options)

/** "RIR 2", "RIR 5+" or "Failure", for a set's effort. */
export function effortLabel(rir: number): string {
  if (rir === 0) return 'Failure'
  return `RIR ${rir}${rir >= TOP ? '+' : ''}`
}

/** The same effort on the RPE scale (RPE 10 = failure), for anyone who thinks in RPE. */
export const rpeOf = (rir: number) => Math.max(10 - rir, 1)

/** Average reps in reserve over the rated working sets, or null when none were rated. */
export function averageRir(sets: Rated[]): number | null {
  const rated = sets.filter((s) => !isWarmup(s) && s.rir != null).map((s) => s.rir!)
  if (rated.length === 0) return null
  return Math.round((rated.reduce((t, r) => t + r, 0) / rated.length) * 10) / 10
}

/** True when every working set was rated and each one left at least `EFFORT.easyRir` reps. */
export function allEasy(sets: Rated[]): boolean {
  const working = sets.filter((s) => !isWarmup(s))
  return working.length > 0 && working.every((s) => s.rir != null && s.rir >= EFFORT.easyRir)
}
