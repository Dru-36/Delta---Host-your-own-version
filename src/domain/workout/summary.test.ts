import { describe, expect, it } from 'vitest'
import type { SetType, TrackingType } from '../../db/types'
import type { PrKind } from './prs'
import { muscleCredit } from './series'
import { bestSet, buildFinishSummary, change, previousComparable, type SummaryExercise, type SummaryItem, type SummarySession, type SummarySet } from './summary'

let n = 0
const set = (weight_kg: number | null, reps: number | null, set_type: SetType = 'normal', completed = true): SummarySet => ({
  id: `set${n++}`,
  set_type,
  weight_kg,
  reps,
  duration_seconds: null,
  distance_km: null,
  completed_at: completed ? '2026-10-01T10:00:00.000Z' : null,
})
const ex = (name: string, primary: string, secondary: string[] = [], tracking: TrackingType = 'weight_reps'): SummaryExercise => ({
  name,
  tracking_type: tracking,
  primary_muscle: primary,
  secondary_muscles: secondary,
})
const BENCH = ex('Bench press', 'chest', ['triceps', 'shoulders'])
const SQUAT = ex('Squat', 'quadriceps', ['glutes'])
const ROW = ex('Row', 'middle back', ['biceps'])
const CURL = ex('Curl', 'biceps')
const lib: Record<string, SummaryExercise> = { bench: BENCH, squat: SQUAT, row: ROW, curl: CURL }
const item = (exercise_id: string, sets: SummarySet[]): SummaryItem => ({ exercise_id, exercise: lib[exercise_id], sets })
const session = (
  id: string,
  day: number,
  items: SummaryItem[],
  opts: { routine?: string | null; minutes?: number; deleted?: boolean; finished?: boolean } = {},
): SummarySession => {
  const start = Date.UTC(2026, 9, day, 18)
  return {
    id,
    routine_id: opts.routine ?? null,
    started_at: new Date(start).toISOString(),
    finished_at: opts.finished === false ? null : new Date(start + (opts.minutes ?? 60) * 60_000).toISOString(),
    deleted_at: opts.deleted ? '2026-10-20T00:00:00.000Z' : null,
    items,
  }
}
const ids = (s: SummarySession | null) => s?.id ?? null

describe('previousComparable', () => {
  const push = () => [item('bench', [set(80, 8)])]

  it('picks the latest earlier session of the same routine, whatever ran in between', () => {
    const now = session('now', 10, push(), { routine: 'A' })
    const others = [
      session('a1', 3, push(), { routine: 'A' }),
      session('a2', 6, push(), { routine: 'A' }),
      session('b', 8, push(), { routine: 'B' }),
      session('free', 9, push()),
    ]
    expect(ids(previousComparable(now, others))).toBe('a2')
  })

  it('compares a routine by id, so a renamed or edited routine still matches', () => {
    const now = session('now', 10, [item('squat', [set(100, 5)])], { routine: 'A' })
    expect(ids(previousComparable(now, [session('a', 5, push(), { routine: 'A' })]))).toBe('a')
  })

  it('returns null for the first run of a routine rather than another workout', () => {
    const now = session('now', 10, push(), { routine: 'A' })
    expect(previousComparable(now, [session('b', 8, push(), { routine: 'B' }), session('free', 9, push())])).toBeNull()
  })

  it('orders by start time, so a backdated session compares with what came before its date', () => {
    // Logged last, but dated the 5th.
    const backdated = session('back', 5, push(), { routine: 'A' })
    const others = [session('a3', 3, push(), { routine: 'A' }), session('a8', 8, push(), { routine: 'A' })]
    expect(ids(previousComparable(backdated, others))).toBe('a3')
    // And the session after it now compares with the backdated one.
    expect(ids(previousComparable(session('a9', 9, push(), { routine: 'A' }), [...others, backdated]))).toBe('a8')
    expect(ids(previousComparable(session('a7', 7, push(), { routine: 'A' }), [...others, backdated]))).toBe('back')
  })

  it('skips deleted and unfinished sessions and the session itself', () => {
    const now = session('now', 10, push(), { routine: 'A' })
    const others = [
      session('old', 2, push(), { routine: 'A' }),
      session('gone', 8, push(), { routine: 'A', deleted: true }),
      session('open', 9, push(), { routine: 'A', finished: false }),
      { ...now },
    ]
    expect(ids(previousComparable(now, others))).toBe('old')
  })

  it('without a routine, picks the latest earlier session sharing at least half the exercises', () => {
    const now = session('now', 10, [item('bench', [set(80, 8)]), item('row', [set(60, 10)])])
    const others = [
      session('same', 4, [item('bench', [set(80, 8)]), item('row', [set(60, 10)])], { routine: 'A' }),
      session('half', 6, [item('bench', [set(80, 8)]), item('curl', [set(12, 10)])]),
      session('legs', 9, [item('squat', [set(100, 5)])]),
      session('big', 8, [item('bench', [set(80, 8)]), item('squat', [set(100, 5)]), item('curl', [set(12, 10)])]),
    ]
    // 'legs' shares nothing and 'big' only 1 of 3; 'half' shares 1 of 2.
    expect(ids(previousComparable(now, others))).toBe('half')
  })

  it('without a routine, returns null when nothing earlier is alike', () => {
    const now = session('now', 10, [item('bench', [set(80, 8)])])
    expect(previousComparable(now, [session('legs', 9, [item('squat', [set(100, 5)])])])).toBeNull()
    expect(previousComparable(session('empty', 10, []), [session('legs', 9, [item('squat', [set(100, 5)])])])).toBeNull()
  })

  it('returns null with no history', () => {
    expect(previousComparable(session('now', 10, [], { routine: 'A' }), [])).toBeNull()
  })
})

describe('bestSet', () => {
  it('takes the heaviest working set, then most reps, ignoring warm-ups and empty sets', () => {
    const top = set(80, 6)
    expect(bestSet([set(100, 3, 'warmup'), set(80, 5), top, set(60, 12), set(null, null)], 'weight_reps')).toBe(top)
    expect(bestSet([set(100, 5, 'warmup')], 'weight_reps')).toBeNull()
    expect(bestSet([set(120, 0), top], 'weight_reps')).toBe(top)
  })
})

describe('change', () => {
  it('reads within 3% of last time as level', () => {
    expect(change(1030, 1000).trend).toBe('level')
    expect(change(970, 1000).trend).toBe('level')
    expect(change(1031, 1000)).toEqual({ now: 1031, before: 1000, delta: 31, trend: 'up' })
    expect(change(969, 1000).trend).toBe('down')
    expect(change(0, 0).trend).toBe('level')
    expect(change(500, 0).trend).toBe('up')
  })
})

describe('muscleCredit', () => {
  it('credits the primary muscle fully and each secondary half', () => {
    expect(muscleCredit(BENCH, 4)).toEqual([['chest', 4], ['triceps', 2], ['shoulders', 2]])
    expect(muscleCredit(ex('X', 'chest', ['chest', 'lats', 'lats']), 2)).toEqual([['chest', 2], ['lats', 1]])
    expect(muscleCredit(BENCH, 0)).toEqual([])
  })
})

describe('buildFinishSummary', () => {
  it('counts working sets only for volume, set count and best set', () => {
    const now = session('now', 10, [item('bench', [set(60, 10, 'warmup'), set(80, 8), set(80, 7), set(40, 5, 'normal', false)])], { minutes: 50 })
    const s = buildFinishSummary(now, [], new Map())
    expect(s.volume).toBe(80 * 8 + 80 * 7)
    expect(s.workingSets).toBe(2)
    expect(s.durationMs).toBe(50 * 60_000)
    expect(s.exercises[0]).toMatchObject({ exerciseId: 'bench', name: 'Bench press', workingSets: 2, volume: 1200, previousBest: null, outcome: null })
    expect(s.exercises[0]!.best).toMatchObject({ weight_kg: 80, reps: 8 })
    expect(s.previous).toBeNull()
  })

  it('compares volume and duration with the previous comparable session', () => {
    const prev = session('prev', 3, [item('bench', [set(100, 5, 'warmup'), set(80, 8), set(80, 8)])], { routine: 'A', minutes: 60 })
    const now = session('now', 10, [item('bench', [set(80, 8), set(80, 8), set(80, 8)])], { routine: 'A', minutes: 61 })
    const s = buildFinishSummary(now, [prev], new Map())
    expect(s.previous).toEqual({
      sessionId: 'prev',
      startedAt: prev.started_at,
      volume: { now: 1920, before: 1280, delta: 640, trend: 'up' },
      durationMs: { now: 61 * 60_000, before: 60 * 60_000, delta: 60_000, trend: 'level' },
    })
  })

  it('compares each exercise with its last appearance in any earlier workout', () => {
    const now = session('now', 10, [item('bench', [set(80, 9)]), item('row', [set(60, 10)]), item('squat', [set(100, 5)])], { routine: 'A' })
    const others = [
      session('a', 3, [item('bench', [set(80, 8)]), item('row', [set(65, 10)])], { routine: 'A' }),
      session('free', 6, [item('bench', [set(80, 9), set(85, 2, 'warmup')])]),
      session('later', 12, [item('squat', [set(90, 5)])]),
    ]
    const rows = buildFinishSummary(now, others, new Map()).exercises
    expect(rows.map((r) => [r.exerciseId, r.outcome])).toEqual([
      ['bench', 'matched'], // vs 'free', the more recent, whose warm-up doesn't count
      ['row', 'below'],
      ['squat', null], // only done after this session
    ])
    expect(rows[0]!.previousStartedAt).toBe(others[1]!.started_at)
    expect(rows[0]!.previousBest).toMatchObject({ weight_kg: 80, reps: 9 })
  })

  it('skips an earlier workout where the exercise was only warmed up', () => {
    const now = session('now', 10, [item('bench', [set(85, 5)])])
    const others = [
      session('real', 3, [item('bench', [set(80, 5)])]),
      session('warm', 6, [item('bench', [set(60, 10, 'warmup')])]),
    ]
    const [row] = buildFinishSummary(now, others, new Map()).exercises
    expect(row).toMatchObject({ outcome: 'beat', previousBest: { weight_kg: 80 }, previousStartedAt: others[0]!.started_at })
  })

  it('merges an exercise entered twice into one row', () => {
    const now = session('now', 10, [item('bench', [set(80, 8)]), item('row', [set(60, 10)]), item('bench', [set(90, 3)])])
    const s = buildFinishSummary(now, [], new Map())
    expect(s.exercises.map((r) => [r.exerciseId, r.workingSets])).toEqual([['bench', 2], ['row', 1]])
    expect(s.exercises[0]!.best).toMatchObject({ weight_kg: 90 })
  })

  it('lists PRs in session order with names and headline flags', () => {
    const heavy = set(100, 5)
    const reps = set(60, 12)
    const now = session('now', 10, [item('bench', [set(60, 10, 'warmup'), heavy]), item('row', [reps])])
    const prs = new Map<string, PrKind[]>([
      [heavy.id, ['weight', 'e1rm']],
      [reps.id, ['reps_at_weight']],
      ['another-session', ['weight']],
    ])
    const s = buildFinishSummary(now, [], prs)
    expect(s.prs).toEqual([
      { setId: heavy.id, exerciseId: 'bench', name: 'Bench press', tracking: 'weight_reps', set: heavy, kinds: ['weight', 'e1rm'], headline: true },
      { setId: reps.id, exerciseId: 'row', name: 'Row', tracking: 'weight_reps', set: reps, kinds: ['reps_at_weight'], headline: false },
    ])
    expect(s.prCount).toBe(3)
  })

  it('ranks muscles by working sets with secondary muscles at half', () => {
    const now = session('now', 10, [
      item('bench', [set(40, 10, 'warmup'), set(80, 8), set(80, 8), set(80, 8)]),
      item('row', [set(60, 10), set(60, 10)]),
      item('curl', [set(12, 10), set(12, 10)]),
    ])
    expect(buildFinishSummary(now, [], new Map()).muscles).toEqual([
      { muscle: 'biceps', sets: 3 },
      { muscle: 'chest', sets: 3 },
      { muscle: 'middle back', sets: 2 },
      { muscle: 'shoulders', sets: 1.5 },
      { muscle: 'triceps', sets: 1.5 },
    ])
  })
})
