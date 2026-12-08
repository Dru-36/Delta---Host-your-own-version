import type { TrackingType } from '../../db/types'
import { e1rm } from './e1rm'
import { isWarmup, type SetValues } from './sets'

export type PrKind = 'weight' | 'e1rm' | 'reps_at_weight' | 'volume' | 'reps' | 'added_weight' | 'distance' | 'duration'

export const PR_LABEL: Record<PrKind, string> = {
  weight: 'Heaviest weight',
  e1rm: 'Best est. 1RM',
  reps_at_weight: 'Most reps at weight',
  volume: 'Best set volume',
  reps: 'Most reps',
  added_weight: 'Heaviest added weight',
  distance: 'Longest distance',
  duration: 'Longest duration',
}

/** Short names for tight places such as the finish summary's Records card. */
export const PR_SHORT_LABEL: Record<PrKind, string> = {
  weight: 'Heaviest',
  e1rm: 'Best 1RM',
  reps_at_weight: 'Most reps',
  volume: 'Best volume',
  reps: 'Most reps',
  added_weight: 'Heaviest added',
  distance: 'Furthest',
  duration: 'Longest',
}

export interface TimedSet extends SetValues {
  id: string
  completed_at: string
  /** The session the set belongs to. Sets in the exercise's first session form the baseline. */
  session_id?: string
}

export interface Records {
  weight?: number
  e1rm?: number
  volume?: number
  reps?: number
  added_weight?: number
  distance?: number
  duration?: number
  repsAtWeight: Map<number, number>
}

export type Metric = Exclude<keyof Records, 'repsAtWeight'>

/** The values one set contributes to each record, by tracking type. */
function metrics(s: SetValues, tracking: TrackingType): Partial<Record<Metric, number>> {
  const pos = (v: number | null) => (v !== null && v > 0 ? v : undefined)
  switch (tracking) {
    case 'weight_reps': {
      if (s.weight_kg === null || s.reps === null || s.reps <= 0) return {}
      return {
        weight: pos(s.weight_kg),
        e1rm: e1rm(s.weight_kg, s.reps) ?? undefined,
        volume: pos(s.weight_kg * s.reps),
      }
    }
    case 'bodyweight':
      return { reps: pos(s.reps), added_weight: s.reps ? pos(s.weight_kg) : undefined }
    case 'cardio':
      return { distance: pos(s.distance_km), duration: pos(s.duration_seconds) }
  }
}

/**
 * Walks an exercise's completed sets in the order they were done and returns, for each set,
 * the records it broke. Warm-ups never count. A record only breaks when there was an
 * earlier value to beat, and nothing is flagged during the exercise's first session:
 * that whole session sets the baseline.
 */
export function prTimeline(
  sets: TimedSet[],
  tracking: TrackingType,
): { prs: Map<string, PrKind[]>; records: Records; holders: Partial<Record<Metric, string>> } {
  const ordered = sets
    .filter((s) => !isWarmup(s))
    .sort((a, b) => a.completed_at.localeCompare(b.completed_at) || a.id.localeCompare(b.id))
  const records: Records = { repsAtWeight: new Map() }
  const prs = new Map<string, PrKind[]>()
  /** Which set currently holds each record. */
  const holders: Partial<Record<Metric, string>> = {}

  const baseline = ordered[0]?.session_id
  for (const s of ordered) {
    const inBaseline = baseline !== undefined && s.session_id === baseline
    const kinds: PrKind[] = []
    for (const [k, v] of Object.entries(metrics(s, tracking)) as [Metric, number | undefined][]) {
      if (v === undefined) continue
      const best = records[k]
      if (best !== undefined && v > best + 1e-9) kinds.push(k)
      if (best === undefined || v > best) {
        records[k] = v
        holders[k] = s.id
      }
    }
    if (tracking === 'weight_reps' && s.weight_kg !== null && s.reps !== null && s.reps > 0) {
      const best = records.repsAtWeight.get(s.weight_kg)
      if (best !== undefined && s.reps > best) kinds.push('reps_at_weight')
      if (best === undefined || s.reps > best) records.repsAtWeight.set(s.weight_kg, s.reps)
    }
    if (kinds.length && !inBaseline) prs.set(s.id, kinds)
  }
  return { prs, records, holders }
}
