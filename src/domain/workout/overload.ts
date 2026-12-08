import type { PlannedSet, TrackingType } from '../../db/types'
import { EFFORT, OVERLOAD } from '../config'
import { allEasy } from './effort'
import type { PrKind } from './prs'
import { isWarmup, type SetValues } from './sets'

export type TargetValues = Pick<SetValues, 'weight_kg' | 'reps'>

/** How a completed set compares with the matching set last time. */
export type Outcome = 'beat' | 'matched' | 'below'

export const round = (n: number) => Math.round(n * 1000) / 1000

/** The rep range for one set: the routine's when it has one, else the defaults. */
export function rangeFor(plan: PlannedSet | undefined): { min: number; max: number } {
  const max = plan?.target_reps_max ?? plan?.target_reps_min ?? OVERLOAD.defaultRepMax
  const min = plan?.target_reps_min ?? Math.min(OVERLOAD.defaultRepMin, max)
  return { min, max }
}

/**
 * The numbers to beat for each set this session, by double progression: add a rep on every
 * working set until all of them reached the top of the rep range last time, then add one
 * weight step and restart at the bottom of the range. Warm-ups repeat last time. When every
 * working set reached the top with reps to spare (rated easy), the weight jumps further.
 *
 * `previous` is last session's matching set for each current set (see matchPrevious), and
 * `plan` the routine's planned sets in the same order. Returns null where there's nothing to
 * go on, or for cardio, where the screen falls back to last time's values.
 */
export function overloadTargets(
  current: Pick<SetValues, 'set_type'>[],
  previous: (SetValues | null)[],
  plan: PlannedSet[] | undefined,
  tracking: TrackingType,
  stepKg: number,
): (TargetValues | null)[] {
  return doubleProgression(current, previous, plan, tracking, stepKg).targets
}

/** overloadTargets, plus how many weight steps it added (0 while reps are still climbing). */
export function doubleProgression(
  current: Pick<SetValues, 'set_type'>[],
  previous: (SetValues | null)[],
  plan: PlannedSet[] | undefined,
  tracking: TrackingType,
  stepKg: number,
): { targets: (TargetValues | null)[]; weightSteps: number } {
  if (tracking === 'cardio') return { targets: current.map(() => null), weightSteps: 0 }

  const working = current.flatMap((s, i) =>
    isWarmup(s) ? [] : [{ prev: previous[i] ?? null, range: rangeFor(plan?.[i]) }],
  )
  const lastTime = working.filter((w) => w.prev?.reps != null)
  // Bodyweight moves add reps only; the added weight is up to you.
  const bumpWeight =
    tracking === 'weight_reps' &&
    lastTime.length > 0 &&
    lastTime.length === working.length &&
    lastTime.every((w) => w.prev!.weight_kg !== null && w.prev!.reps! >= w.range.max)
  const weightSteps = bumpWeight && allEasy(lastTime.map((w) => w.prev!)) ? EFFORT.easyWeightSteps : 1

  const targets = current.map((s, i) => {
    const prev = previous[i] ?? null
    if (!prev || prev.reps === null) return null
    if (isWarmup(s)) return { weight_kg: prev.weight_kg, reps: prev.reps }
    const range = rangeFor(plan?.[i])
    if (bumpWeight) return { weight_kg: round(prev.weight_kg! + stepKg * weightSteps), reps: range.min }
    if (tracking === 'bodyweight') return { weight_kg: prev.weight_kg, reps: prev.reps + 1 }
    // Sets already at the top hold while the others catch up.
    return { weight_kg: prev.weight_kg, reps: prev.reps >= range.max ? prev.reps : prev.reps + 1 }
  })
  return { targets, weightSteps: bumpWeight ? weightSteps : 0 }
}

/** Compares a completed set with last time's: heavier, more reps at the same weight, or further/longer. */
export function compareSet(
  done: SetValues,
  prev: SetValues | null,
  tracking: TrackingType,
): Outcome | null {
  if (!prev) return null
  const cmp = (a: number | null, b: number | null) => (a ?? 0) - (b ?? 0)
  let order: number
  if (tracking === 'cardio') {
    const d = cmp(done.distance_km, prev.distance_km)
    order = d !== 0 ? d : cmp(done.duration_seconds, prev.duration_seconds)
  } else {
    if (done.reps === null || prev.reps === null) return null
    const w = cmp(done.weight_kg, prev.weight_kg)
    order = w !== 0 && done.reps > 0 ? w : done.reps - prev.reps
  }
  return order > 0 ? 'beat' : order === 0 ? 'matched' : 'below'
}

/**
 * Whether a set's records deserve the personal-best treatment. "Most reps at this weight" on
 * its own is just beating last time, which the green chip already marks.
 */
export const isHeadlinePr = (kinds: PrKind[] | undefined): kinds is PrKind[] =>
  !!kinds?.some((k) => k !== 'reps_at_weight')
