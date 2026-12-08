import type { Exercise, TrackingType, WorkoutSession } from '../../db/types'
import { SUMMARY } from '../config'
import { compareSet, isHeadlinePr, type Outcome } from './overload'
import type { PrKind } from './prs'
import { muscleCredit } from './series'
import { hasValues, isWarmup, type SetValues } from './sets'
import { setVolume } from './volume'

export type SummaryExercise = Pick<Exercise, 'name' | 'tracking_type' | 'primary_muscle' | 'secondary_muscles'>

export interface SummarySet extends SetValues {
  id: string
  completed_at: string | null
}

export interface SummaryItem {
  exercise_id: string
  exercise: SummaryExercise | undefined
  /** In set order. Sets not yet ticked are ignored. */
  sets: SummarySet[]
}

export interface SummarySession extends Pick<WorkoutSession, 'id' | 'routine_id' | 'started_at' | 'finished_at' | 'deleted_at'> {
  items: SummaryItem[]
}

export type Trend = 'up' | 'level' | 'down'

export interface Change {
  now: number
  before: number
  delta: number
  trend: Trend
}

export interface SummaryPr {
  setId: string
  exerciseId: string
  name: string
  tracking: TrackingType
  set: SummarySet
  kinds: PrKind[]
  /** Worth the personal-best treatment (see isHeadlinePr). */
  headline: boolean
}

export interface ExerciseRow {
  exerciseId: string
  name: string
  tracking: TrackingType
  workingSets: number
  volume: number
  /** Today's best working set, or null with only warm-ups. */
  best: SummarySet | null
  /** Best working set the last time this exercise was done before today, from any workout. */
  previousBest: SummarySet | null
  previousStartedAt: string | null
  /** best against previousBest; null when either is missing. */
  outcome: Outcome | null
}

export interface FinishSummary {
  /** Null while the session is unfinished. */
  durationMs: number | null
  /** Working sets only, as in history. */
  volume: number
  workingSets: number
  /** Records broken, counted as history counts them (one per kind). */
  prCount: number
  previous: {
    sessionId: string
    startedAt: string
    volume: Change
    durationMs: Change | null
  } | null
  prs: SummaryPr[]
  exercises: ExerciseRow[]
  /** Working sets per muscle, secondary muscles weighted, most first. */
  muscles: { muscle: string; sets: number }[]
}

const done = (s: SummarySet) => s.completed_at !== null
const startMs = (s: SummarySession) => Date.parse(s.started_at)
const durationOf = (s: SummarySession) => (s.finished_at ? Date.parse(s.finished_at) - startMs(s) : null)
const trackingOf = (it: SummaryItem): TrackingType => it.exercise?.tracking_type ?? 'weight_reps'

/** Finished, live sessions that started before `session`, newest first. */
function earlierSessions<T extends SummarySession>(session: SummarySession, others: T[]): T[] {
  return others
    .filter((o) => o.id !== session.id && o.deleted_at === null && o.finished_at !== null && startMs(o) < startMs(session))
    .sort((a, b) => startMs(b) - startMs(a))
}

const exercisesDone = (s: SummarySession) => new Set(s.items.filter((it) => it.sets.some(done)).map((it) => it.exercise_id))

/**
 * The workout to compare `session` with: the latest earlier one from the same routine (by id, so
 * renames and edits to the routine don't matter), else for a workout without a routine the
 * latest earlier one sharing at least half the exercises of the larger of the two. Ordered by
 * start time, so a backdated workout compares with what came before its date. Null rather than
 * an unlike workout, such as the first run of a routine or a one-off day of new lifts.
 */
export function previousComparable<T extends SummarySession>(session: SummarySession, others: T[]): T | null {
  const earlier = earlierSessions(session, others)
  if (session.routine_id) return earlier.find((o) => o.routine_id === session.routine_id) ?? null
  const mine = exercisesDone(session)
  if (!mine.size) return null
  return (
    earlier.find((o) => {
      const theirs = exercisesDone(o)
      const shared = [...mine].filter((id) => theirs.has(id)).length
      return shared / Math.max(mine.size, theirs.size) >= SUMMARY.minExerciseOverlap
    }) ?? null
  )
}

/** The strongest working set by the same ordering as the beat/level/below chips. */
export function bestSet<T extends SetValues>(sets: T[], tracking: TrackingType): T | null {
  let best: T | null = null
  for (const s of sets) {
    if (isWarmup(s) || !hasValues(s, tracking) || (tracking !== 'cardio' && !s.reps)) continue
    if (!best || compareSet(s, best, tracking) === 'beat') best = s
  }
  return best
}

export function change(now: number, before: number): Change {
  const delta = now - before
  const trend = Math.abs(delta) <= Math.abs(before) * SUMMARY.levelFraction ? 'level' : delta > 0 ? 'up' : 'down'
  return { now, before, delta, trend }
}

/** Each exercise once, in first-seen order, with the completed sets of every entry for it. */
function byExercise(s: Pick<SummarySession, 'items'>): { id: string; item: SummaryItem; sets: SummarySet[] }[] {
  const out = new Map<string, { id: string; item: SummaryItem; sets: SummarySet[] }>()
  for (const it of s.items) {
    const sets = it.sets.filter(done)
    if (!sets.length) continue
    const row = out.get(it.exercise_id)
    if (row) row.sets.push(...sets)
    else out.set(it.exercise_id, { id: it.exercise_id, item: it, sets })
  }
  return [...out.values()]
}

/**
 * Everything the finish screen shows. `others` is every other session with its items (they're
 * filtered here), and `prs` the records broken by each set, from loadPrData.
 */
export function buildFinishSummary(
  session: SummarySession,
  others: SummarySession[],
  prs: Map<string, PrKind[]>,
): FinishSummary {
  const earlier = earlierSessions(session, others)
  const rows = byExercise(session)

  const exercises: ExerciseRow[] = rows.map(({ id, item, sets }) => {
    const tracking = trackingOf(item)
    // The last workout with a working set of it: one with only warm-ups has no best to compare with.
    const bestIn = (o: SummarySession) =>
      bestSet(o.items.filter((it) => it.exercise_id === id).flatMap((it) => it.sets.filter(done)), tracking)
    let prevSession: SummarySession | undefined
    let previousBest: SummarySet | null = null
    for (const o of earlier) if ((previousBest = bestIn(o))) { prevSession = o; break }
    const best = bestSet(sets, tracking)
    return {
      exerciseId: id,
      name: item.exercise?.name ?? '',
      tracking,
      workingSets: sets.filter((s) => !isWarmup(s)).length,
      volume: sets.reduce((v, s) => v + setVolume(s, tracking), 0),
      best,
      previousBest,
      previousStartedAt: previousBest ? prevSession!.started_at : null,
      outcome: best ? compareSet(best, previousBest, tracking) : null,
    }
  })

  const summaryPrs: SummaryPr[] = rows.flatMap(({ id, item, sets }) =>
    sets.flatMap((set) => {
      const kinds = prs.get(set.id)
      if (!kinds?.length) return []
      const tracking = trackingOf(item)
      return [{ setId: set.id, exerciseId: id, name: item.exercise?.name ?? '', tracking, set, kinds, headline: isHeadlinePr(kinds) }]
    }),
  )

  const volume = exercises.reduce((v, e) => v + e.volume, 0)
  const durationMs = durationOf(session)
  const prev = previousComparable(session, others)
  const prevVolume = prev ? byExercise(prev).reduce((v, r) => v + r.sets.reduce((t, s) => t + setVolume(s, trackingOf(r.item)), 0), 0) : 0
  const prevDuration = prev ? durationOf(prev) : null

  return {
    durationMs,
    volume,
    workingSets: exercises.reduce((n, e) => n + e.workingSets, 0),
    prCount: summaryPrs.reduce((n, p) => n + p.kinds.length, 0),
    previous: prev && {
      sessionId: prev.id,
      startedAt: prev.started_at,
      volume: change(volume, prevVolume),
      durationMs: durationMs !== null && prevDuration !== null ? change(durationMs, prevDuration) : null,
    },
    prs: summaryPrs,
    exercises,
    muscles: musclesWorked(session.items),
  }
}

/** Working sets per muscle for a workout's ticked sets, secondary muscles weighted, most first. */
export function musclesWorked(items: SummaryItem[]): FinishSummary['muscles'] {
  const totals = new Map<string, number>()
  for (const { item, sets } of byExercise({ items }))
    if (item.exercise)
      for (const [m, n] of muscleCredit(item.exercise, sets.filter((s) => !isWarmup(s)).length)) totals.set(m, (totals.get(m) ?? 0) + n)
  return [...totals].map(([muscle, sets]) => ({ muscle, sets })).sort((a, b) => b.sets - a.sets || a.muscle.localeCompare(b.muscle))
}
