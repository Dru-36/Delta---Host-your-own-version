// Workouts Fitbit recorded: which types count as training, matching them to Delta sessions, and the
// days they add to the streak. Pure.

/**
 * Google ExerciseTypes that aren't training: transport, chores, hobbies. The Worker drops these, so
 * they never reach History or the streak. (Real data: Fitbit auto-detects motorcycle rides.)
 */
export const NON_TRAINING: ReadonlySet<string> = new Set([
  'MOTORCYCLE', 'MOTOCROSS', 'ELECTRIC_BIKE', 'ELECTRIC_SCOOTER', 'SCOOTERING', 'SNOWMOBILING',
  'SAILING', 'FISHING', 'HUNTING', 'SHOOTING', 'BILLIARDS', 'CROQUET', 'PAINTING', 'CARPENTRY',
  'MUSICAL_PERFORMANCE', 'MEDITATE', 'CLEANING', 'HOUSEHOLD_CHORES', 'GARDENING', 'MOWING_LAWN',
  'WEEDING', 'HOEING', 'SHOVELING', 'PARAGLIDING', 'SKYDIVING',
])

export const FITBIT_WORKOUT = {
  /** A Fitbit workout this long or longer makes its date a trained day. */
  streakMinutes: 20,
  /** Overlap, as a share of the shorter of the two, that makes a Fitbit workout the same as a Delta session. */
  matchOverlap: 0.5,
} as const

/** What matching needs from a Fitbit workout row. Times are local ISO with offset. */
export interface FitbitWorkoutLike {
  id: string
  date: string
  start_time: string
  end_time: string
  active_min: number | null
  hidden: boolean
}

/** What matching needs from a finished Delta session. Times are UTC ISO (started_at, finished_at). */
export interface SessionLike {
  id: string
  started_at: string
  finished_at: string | null
}

export const isTraining = (exerciseType: string): boolean => !NON_TRAINING.has(exerciseType)

/**
 * Fitbit workout id → Delta session id, for each Fitbit workout that overlaps a finished session by
 * at least matchOverlap of the shorter one. Each session takes at most one workout (the biggest overlap).
 * Hidden workouts never match.
 */
export function matchWorkouts(workouts: readonly FitbitWorkoutLike[], sessions: readonly SessionLike[]): Map<string, string> {
  // Date.parse honours the offset, so Fitbit's local times and Delta's UTC ones compare as instants.
  const pairs: { workout: string; session: string; overlap: number }[] = []
  for (const w of workouts) {
    if (w.hidden) continue
    const ws = Date.parse(w.start_time)
    const we = Date.parse(w.end_time)
    for (const s of sessions) {
      if (s.finished_at === null) continue
      const ss = Date.parse(s.started_at)
      const se = Date.parse(s.finished_at)
      const shorter = Math.min(we - ws, se - ss)
      if (!(shorter > 0)) continue
      const overlap = Math.max(0, Math.min(we, se) - Math.max(ws, ss)) / shorter
      if (overlap >= FITBIT_WORKOUT.matchOverlap) pairs.push({ workout: w.id, session: s.id, overlap })
    }
  }
  // Biggest overlap first; each workout and each session is used once.
  pairs.sort((a, b) => b.overlap - a.overlap)
  const out = new Map<string, string>()
  const taken = new Set<string>()
  for (const p of pairs) {
    if (out.has(p.workout) || taken.has(p.session)) continue
    out.set(p.workout, p.session)
    taken.add(p.session)
  }
  return out
}

/**
 * Dates a Fitbit workout makes trained: visible, unmatched, at least streakMinutes long (active_min,
 * else end − start). Matched ones don't need to: their session already trains the day.
 */
export function fitbitTrainedDates(workouts: readonly FitbitWorkoutLike[], matched: ReadonlyMap<string, string>): Set<string> {
  const out = new Set<string>()
  for (const w of workouts) {
    if (w.hidden || matched.has(w.id)) continue
    const minutes = w.active_min ?? (Date.parse(w.end_time) - Date.parse(w.start_time)) / 60_000
    if (minutes >= FITBIT_WORKOUT.streakMinutes) out.add(w.date)
  }
  return out
}
