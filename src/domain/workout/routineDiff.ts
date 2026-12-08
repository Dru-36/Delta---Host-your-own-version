import type { SetType } from '../../db/types'

export interface ExerciseShape {
  exercise_id: string
  superset_group: number | null
  set_types: SetType[]
}

/**
 * Whether a finished session's structure differs from the routine it started from:
 * different exercises, order, superset grouping, or number or type of sets.
 * Logged weights and reps never count as a difference.
 */
export function differsFromRoutine(session: ExerciseShape[], routine: ExerciseShape[]): boolean {
  if (session.length !== routine.length) return true
  return session.some((s, i) => {
    const r = routine[i]!
    return (
      s.exercise_id !== r.exercise_id ||
      s.superset_group !== r.superset_group ||
      s.set_types.length !== r.set_types.length ||
      s.set_types.some((t, j) => t !== r.set_types[j])
    )
  })
}
