import type { PlannedSet, ProgressionRule, TrackingType } from '../../db/types'
import { EFFORT } from '../config'
import { allEasy } from './effort'
import { doubleProgression, rangeFor, round, type TargetValues } from './overload'
import { isWarmup, type SetValues } from './sets'

export const RULES: ProgressionRule[] = ['double', 'linear', 'off']

export const RULE_NAME: Record<ProgressionRule, string> = {
  double: 'Double progression',
  linear: 'Linear progression',
  off: 'No progression',
}

export const RULE_DESCRIPTION: Record<ProgressionRule, string> = {
  double: 'Add a rep each session. Once every set reaches the top of the range, add weight and go back to the bottom.',
  linear: 'Same reps every session. Hit them on every set and the weight goes up; miss one and it stays.',
  off: 'Targets stay at what you did last time.',
}

/** The rule an exercise follows: the routine's choice, double progression otherwise. Only weighted lifts can change it. */
export const ruleFor = (rule: ProgressionRule | null | undefined, tracking: TrackingType): ProgressionRule =>
  tracking === 'weight_reps' ? (rule ?? 'double') : 'double'

export interface NextSession {
  /** The numbers to beat for each set, or null where there's nothing to go on. */
  targets: (TargetValues | null)[]
  /** One line on why the targets are what they are, or null before there's any history. */
  reason: string | null
}

const kg = (n: number) => `${round(n)} kg`

/**
 * What to aim for this session under the exercise's progression rule, from last session's
 * matching sets (`previous`) and the routine's planned sets.
 */
export function nextSession(
  rule: ProgressionRule,
  current: Pick<SetValues, 'set_type'>[],
  previous: (SetValues | null)[],
  plan: PlannedSet[] | undefined,
  tracking: TrackingType,
  stepKg: number,
): NextSession {
  if (tracking === 'cardio') return { targets: current.map(() => null), reason: null }
  const workingIdx = current.flatMap((s, i) => (isWarmup(s) ? [] : [i]))
  const hasHistory = workingIdx.some((i) => previous[i]?.reps != null)
  if (!hasHistory) return { targets: current.map(() => null), reason: null }

  if (rule === 'off') return { targets: current.map(() => null), reason: 'No progression: repeat last time' }
  if (rule === 'linear') return linear(current, previous, plan, workingIdx, stepKg)

  const { targets, weightSteps } = doubleProgression(current, previous, plan, tracking, stepKg)
  const range = rangeFor(plan?.[workingIdx[0]!])
  let reason: string
  if (weightSteps > 0) {
    const spare = weightSteps > 1 ? ' with reps to spare' : ''
    reason = `All sets hit ${range.max}${spare}: +${kg(stepKg * weightSteps)}, back to ${range.min} reps`
  } else if (tracking === 'bodyweight') {
    reason = 'Add a rep each set'
  } else {
    reason = `Add a rep each set until all reach ${range.max}, then add weight`
  }
  return { targets, reason }
}

/** Fixed reps per set; every set hitting them last time adds weight, any miss repeats it. */
function linear(
  current: Pick<SetValues, 'set_type'>[],
  previous: (SetValues | null)[],
  plan: PlannedSet[] | undefined,
  workingIdx: number[],
  stepKg: number,
): NextSession {
  const goal = (i: number) => plan?.[i]?.target_reps_max ?? plan?.[i]?.target_reps_min ?? previous[i]?.reps ?? null
  const miss = workingIdx.find((i) => {
    const prev = previous[i]
    const reps = goal(i)
    return !prev || prev.weight_kg === null || prev.reps === null || reps === null || prev.reps < reps
  })
  const steps = miss === undefined ? (allEasy(workingIdx.map((i) => previous[i]!)) ? EFFORT.easyWeightSteps : 1) : 0

  const targets = current.map((s, i) => {
    const prev = previous[i] ?? null
    if (!prev || prev.reps === null) return null
    if (isWarmup(s)) return { weight_kg: prev.weight_kg, reps: prev.reps }
    const weight = prev.weight_kg === null ? null : round(prev.weight_kg + stepKg * steps)
    return { weight_kg: weight, reps: goal(i) ?? prev.reps }
  })

  let reason: string
  if (miss === undefined) {
    const spare = steps > 1 ? ' with reps to spare' : ''
    reason = `All sets hit their reps${spare}: +${kg(stepKg * steps)}`
  } else {
    const n = workingIdx.indexOf(miss) + 1
    const prev = previous[miss]
    reason = prev?.reps != null && goal(miss) !== null
      ? `Set ${n} got ${prev.reps} of ${goal(miss)}: same weight again`
      : `Set ${n} wasn’t done last time: same weight again`
  }
  return { targets, reason }
}
