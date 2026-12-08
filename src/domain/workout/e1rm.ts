import { EPLEY } from '../config'

/** Epley estimate: weight × (1 + reps / 30). Only for 1–12 reps; null otherwise. */
export function e1rm(weightKg: number | null, reps: number | null): number | null {
  if (weightKg === null || reps === null || weightKg <= 0) return null
  if (reps < EPLEY.minReps || reps > EPLEY.maxReps) return null
  return weightKg * (1 + reps / 30)
}
