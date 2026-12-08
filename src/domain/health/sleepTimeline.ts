// The night stretch by stretch: four facts about it, your usual nights to set them against, and
// one plain sentence. Pure; reads the timeline the Worker keeps (worker/healthMap.ts).
import type { SleepTimeline, StageCode } from '../../../worker/healthMap'
import { byDate, median, priorDays, wallClockMinutes } from './days'
import { clockLabel } from './sleepPlanner'
import type { HealthDayInput } from './types'

export type { SleepTimeline, StageCode }

export const NIGHT = {
  /** Usual is the median of this many prior nights… */
  usualNights: 30,
  /** …once at least this many have the value. */
  usualMin: 7,
  /** REM stretches closer than this are one cycle (a brief wake often splits one). */
  cycleGapMin: 15,
  /** A stage this much above or below usual is worth a sentence. */
  change: 0.15,
  /** This many wake-ups make the night "broken" whatever the stages say. */
  brokenWakeUps: 5,
  /** "Most" of the deep sleep, for the timing clause. */
  most: 0.7,
} as const

const STAGED: ReadonlySet<StageCode> = new Set(['d', 'l', 'r'])

export interface NightFacts {
  /** True when Google staged the night (deep, light, REM); false for a classic night. */
  staged: boolean
  /** From lying down to getting up, minutes. */
  lengthMin: number
  /** From lying down to the first sleep: Google's figure when it sent one. */
  fellAsleepMin: number | null
  /** Awake stretches between falling asleep and the final wake. */
  wakeUps: number
  /** Brief awakenings Google keeps out of the stages. */
  stirs: number
  /** Deep plus REM, minutes, and its share of time asleep (%); null on a classic night. */
  restorativeMin: number | null
  restorativePct: number | null
  /** Separate REM periods; null on a classic night. */
  cycles: number | null
  /** Times out of bed, their total minutes and when the first began (minutes from lying down). */
  outOfBed: { count: number; minutes: number; firstAt: number } | null
}

const num = (v: number | null | undefined): number | null => (v != null && Number.isFinite(v) ? v : null)

/** The REM periods: REM stretches merged when the gap between them is short. */
function remPeriods(t: SleepTimeline): number {
  let periods = 0
  let lastEnd = -Infinity
  for (const [at, len, code] of t.stages) {
    if (code !== 'r') continue
    if (at - lastEnd > NIGHT.cycleGapMin) periods++
    lastEnd = at + len
  }
  return periods
}

/** The four facts and the out-of-bed detail for a row, or null without a timeline. */
export function nightFacts(day: HealthDayInput | null | undefined): NightFacts | null {
  const t = day?.sleep_timeline
  if (!t || t.stages.length === 0) return null
  const staged = t.stages.some(([, , c]) => STAGED.has(c))
  const last = t.stages[t.stages.length - 1]!
  const lengthMin = Math.max(last[0] + last[1], ...t.out.map(([a, l]) => a + l))

  const asleep = t.stages.filter(([, , c]) => c !== 'w')
  const onset = asleep[0]?.[0] ?? null
  const end = asleep.length ? asleep[asleep.length - 1]![0] + asleep[asleep.length - 1]![1] : null
  // Consecutive awake stretches are one wake-up.
  let wakeUps = 0
  let prevAwake = false
  for (const [at, , c] of t.stages) {
    const inside = onset != null && end != null && at > onset && at < end
    if (c === 'w' && inside && !prevAwake) wakeUps++
    prevAwake = c === 'w'
  }

  const deep = num(day!.sleep_deep_minutes)
  const rem = num(day!.sleep_rem_minutes)
  const asleepMin = num(day!.sleep_minutes_asleep)
  const restorativeMin = staged && deep != null && rem != null ? deep + rem : null
  const restorativePct = restorativeMin != null && asleepMin ? (restorativeMin / asleepMin) * 100 : null

  const outMin = t.out.reduce((a, [, l]) => a + l, 0)
  return {
    staged,
    lengthMin,
    fellAsleepMin: num(t.fallAsleepMin) ?? onset,
    wakeUps,
    stirs: t.stirs.length,
    restorativeMin,
    restorativePct,
    cycles: staged ? remPeriods(t) : null,
    outOfBed: t.out.length ? { count: t.out.length, minutes: outMin, firstAt: t.out[0]![0] } : null,
  }
}

export interface Usual {
  /** Median minutes, or null with too few nights. */
  deepMin: number | null
  remMin: number | null
  lightMin: number | null
  awakeMin: number | null
  fellAsleepMin: number | null
  /** The middle half of your REM-cycle counts, rounded, e.g. [4, 5]; null with too few nights. */
  cycles: [number, number] | null
}

function quartiles(xs: number[]): [number, number] | null {
  if (xs.length < NIGHT.usualMin) return null
  const s = [...xs].sort((a, b) => a - b)
  const q = (p: number) => {
    const pos = p * (s.length - 1)
    const lo = Math.floor(pos)
    return s[lo]! + (pos - lo) * (s[Math.min(lo + 1, s.length - 1)]! - s[lo]!)
  }
  return [Math.round(q(0.25)), Math.round(q(0.75))]
}

/** Your usual night before `date`: medians over the prior 30 nights that have each value. */
export function usualNight(days: readonly HealthDayInput[], date: string): Usual {
  const prior = priorDays(byDate(days), date, NIGHT.usualNights).filter((d): d is HealthDayInput => d != null)
  const staged = prior.filter((d) => num(d.sleep_deep_minutes) != null && num(d.sleep_rem_minutes) != null && num(d.sleep_light_minutes) != null)
  const usual = (xs: (number | null)[]) => {
    const vals = xs.filter((x): x is number => x != null)
    return vals.length >= NIGHT.usualMin ? median(vals) : null
  }
  const facts = prior.map(nightFacts).filter((f): f is NightFacts => f != null)
  return {
    deepMin: usual(staged.map((d) => num(d.sleep_deep_minutes))),
    remMin: usual(staged.map((d) => num(d.sleep_rem_minutes))),
    lightMin: usual(staged.map((d) => num(d.sleep_light_minutes))),
    awakeMin: usual(staged.map((d) => num(d.sleep_awake_minutes))),
    fellAsleepMin: usual(facts.map((f) => f.fellAsleepMin)),
    cycles: quartiles(facts.filter((f) => f.staged).map((f) => f.cycles!)),
  }
}

/** Clock time ("02:14") of a point `min` minutes after the night began, or null without a start. */
export function nightClock(day: HealthDayInput | null | undefined, min: number): string | null {
  const start = wallClockMinutes(day?.sleep_start ?? null)
  return start == null ? null : clockLabel(start + min)
}

/** The minute by which `share` of the deep sleep had happened. */
function deepBy(t: SleepTimeline, share: number): number | null {
  const total = t.stages.reduce((a, [, l, c]) => a + (c === 'd' ? l : 0), 0)
  if (total <= 0) return null
  let acc = 0
  for (const [at, len, c] of t.stages) {
    if (c !== 'd') continue
    if (acc + len >= share * total) return at + (share * total - acc)
    acc += len
  }
  return null
}

/**
 * One plain sentence about the night against your usual, or null when there's nothing to compare
 * (a classic night, or fewer than 7 staged nights before it).
 */
export function nightSentence(day: HealthDayInput | null | undefined, facts: NightFacts | null, usual: Usual): string | null {
  if (!day || !facts?.staged) return null
  if (facts.wakeUps >= NIGHT.brokenWakeUps) return `A broken night: you woke ${facts.wakeUps} times.`
  const deep = num(day.sleep_deep_minutes)
  const rem = num(day.sleep_rem_minutes)
  if (deep == null || rem == null || usual.deepMin == null || usual.remMin == null || usual.deepMin <= 0 || usual.remMin <= 0) return null
  const dr = deep / usual.deepMin
  const rr = rem / usual.remMin
  const up = 1 + NIGHT.change
  const down = 1 - NIGHT.change

  if (dr >= up) {
    // Say when, if most of the deep sleep came in the first half of the night.
    const by = deepBy(day.sleep_timeline!, NIGHT.most)
    if (by != null && by <= facts.lengthMin / 2) {
      const start = wallClockMinutes(day.sleep_start)
      if (start != null) {
        const hour = Math.ceil((start + by) / 60) * 60
        return `Deeper than usual, and most of it came before ${clockLabel(hour)}.`
      }
    }
    return 'Deeper than usual.'
  }
  if (dr <= down) return rr >= up ? 'Less deep sleep than usual, but more REM.' : 'Less deep sleep than usual.'
  if (rr >= up) return 'More REM than usual.'
  if (rr <= down) return 'Less REM than usual.'
  return 'A typical night for you.'
}
