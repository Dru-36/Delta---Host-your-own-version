import { STALL } from '../config'
import { e1rm } from './e1rm'
import { isWarmup, type SetValues } from './sets'

export interface Stall {
  /** Sessions in a row without a better estimated 1RM. */
  sessions: number
  /** The suggested lighter working weight. */
  deloadKg: number
}

const bestE1rm = (sets: SetValues[]) =>
  Math.max(0, ...sets.filter((s) => !isWarmup(s)).map((s) => e1rm(s.weight_kg, s.reps) ?? 0))
const topWeight = (sets: SetValues[]) =>
  Math.max(0, ...sets.filter((s) => !isWarmup(s) && s.reps).map((s) => s.weight_kg ?? 0))

/**
 * Whether a weight-and-reps lift has stalled, from its recent sessions' completed sets
 * (oldest first). Only the last two windows of `STALL.sessions` count, so a heavy block from
 * long ago doesn't flag today's lifting. A lift you've already deloaded isn't flagged again.
 */
export function detectStall(sessions: SetValues[][], stepKg: number): Stall | null {
  const n = STALL.sessions
  if (sessions.length < n * 2) return null
  const recent = sessions.slice(-n)
  const before = sessions.slice(-n * 2, -n)
  const bestBefore = Math.max(...before.map(bestE1rm))
  const bestRecent = Math.max(...recent.map(bestE1rm))
  if (bestBefore <= 0 || bestRecent > bestBefore + 1e-9) return null

  const lastTop = topWeight(recent[recent.length - 1]!)
  if (lastTop < Math.max(...before.map(topWeight)) * STALL.stillHeavyFraction) return null

  const deloadKg = Math.round(Math.floor((lastTop * STALL.deloadFraction) / stepKg + 1e-9) * stepKg * 1000) / 1000
  return deloadKg > 0 ? { sessions: n, deloadKg } : null
}
