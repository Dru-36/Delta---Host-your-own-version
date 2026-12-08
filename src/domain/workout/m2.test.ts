import { describe, expect, it } from 'vitest'
import type { SetType } from '../../db/types'
import { e1rm } from './e1rm'
import { prTimeline, type TimedSet } from './prs'
import { exerciseSeries, inRange, rangeStart, weekStart, weeklyMuscleSets, weeklySessions } from './series'

let n = 0
const t = (minute: number) => new Date(Date.UTC(2026, 9, 1, 10, minute)).toISOString()
const set = (weight_kg: number | null, reps: number | null, minute: number, set_type: SetType = 'normal'): TimedSet => ({
  id: `s${n++}`,
  set_type,
  weight_kg,
  reps,
  duration_seconds: null,
  distance_km: null,
  completed_at: t(minute),
})

describe('e1rm (Epley)', () => {
  it('matches hand-worked values', () => {
    expect(e1rm(100, 5)).toBeCloseTo(116.6667, 3) // 100 × (1 + 5/30)
    expect(e1rm(60, 10)).toBeCloseTo(80, 6) // 60 × (1 + 10/30)
    expect(e1rm(140, 1)).toBeCloseTo(144.6667, 3)
  })
  it('only applies to 1–12 reps', () => {
    expect(e1rm(50, 12)).toBeCloseTo(70, 6)
    expect(e1rm(50, 13)).toBeNull()
    expect(e1rm(50, 0)).toBeNull()
    expect(e1rm(null, 5)).toBeNull()
  })
})

describe('prTimeline', () => {
  it('sets a baseline on the first log without flagging anything', () => {
    const { prs } = prTimeline([set(100, 5, 0), set(100, 5, 1)], 'weight_reps')
    expect(prs.size).toBe(0)
  })

  it('treats the whole first session as the baseline', () => {
    const a = { ...set(100, 5, 0), session_id: 'one' }
    const b = { ...set(110, 5, 1), session_id: 'one' }
    const c = { ...set(115, 5, 2), session_id: 'two' }
    const { prs, records } = prTimeline([a, b, c], 'weight_reps')
    expect(prs.has(b.id)).toBe(false)
    expect(prs.get(c.id)).toContain('weight')
    expect(records.weight).toBe(115)
  })

  it('flags heavier weight, better e1RM and bigger volume', () => {
    const a = set(100, 5, 0)
    const b = set(105, 5, 1)
    const { prs } = prTimeline([a, b], 'weight_reps')
    expect(prs.get(b.id)).toEqual(expect.arrayContaining(['weight', 'e1rm', 'volume']))
    expect(prs.get(b.id)).not.toContain('reps_at_weight') // never done 105 before
  })

  it('flags most reps at a weight only when that weight was done before', () => {
    const a = set(80, 8, 0)
    const b = set(80, 9, 1)
    expect(prTimeline([a, b], 'weight_reps').prs.get(b.id)).toEqual(
      expect.arrayContaining(['reps_at_weight', 'e1rm', 'volume']),
    )
  })

  it('never counts warm-ups, even heavier ones', () => {
    const a = set(100, 5, 0)
    const warm = set(120, 3, 1, 'warmup')
    const b = set(102.5, 5, 2)
    const { prs, records } = prTimeline([a, warm, b], 'weight_reps')
    expect(prs.has(warm.id)).toBe(false)
    expect(prs.get(b.id)).toContain('weight') // beats 100, the warm-up 120 is ignored
    expect(records.weight).toBe(102.5)
  })

  it('ignores e1RM above 12 reps but still tracks volume', () => {
    const a = set(50, 10, 0)
    const b = set(50, 15, 1)
    const kinds = prTimeline([a, b], 'weight_reps').prs.get(b.id)!
    expect(kinds).not.toContain('e1rm')
    expect(kinds).toEqual(expect.arrayContaining(['volume', 'reps_at_weight']))
  })

  it('orders by completion time, not input order', () => {
    const later = set(110, 5, 5)
    const earlier = set(100, 5, 0)
    expect(prTimeline([later, earlier], 'weight_reps').prs.get(later.id)).toContain('weight')
  })

  it('handles bodyweight reps and added weight', () => {
    const a = set(null, 10, 0)
    const b = set(null, 12, 1)
    const c = set(10, 8, 2)
    const d = set(15, 6, 3)
    const { prs } = prTimeline([a, b, c, d], 'bodyweight')
    expect(prs.get(b.id)).toEqual(['reps'])
    expect(prs.has(c.id)).toBe(false) // first added weight is the baseline
    expect(prs.get(d.id)).toEqual(['added_weight'])
  })

  it('handles cardio distance and duration', () => {
    const run = (km: number, s: number, minute: number): TimedSet => ({ ...set(null, null, minute), distance_km: km, duration_seconds: s })
    const a = run(5, 1800, 0)
    const b = run(6, 1700, 1)
    expect(prTimeline([a, b], 'cardio').prs.get(b.id)).toEqual(['distance'])
  })
})

describe('exerciseSeries', () => {
  it('matches hand-calculated per-session values', () => {
    const points = exerciseSeries(
      [
        { date: '2026-10-08', sets: [set(60, 10, 0, 'warmup'), set(100, 5, 1), set(100, 4, 2), set(90, 8, 3)] },
        { date: '2026-10-01', sets: [set(95, 5, 0)] },
        { date: '2026-10-05', sets: [set(40, 10, 0, 'warmup')] }, // warm-up only: no point
      ],
      'weight_reps',
    )
    expect(points.map((p) => p.date)).toEqual(['2026-10-01', '2026-10-08'])
    const [first, second] = points
    expect(first!.e1rm).toBeCloseTo(110.8333, 3) // 95 × (1 + 5/30)
    expect(first!.volume).toBe(475)
    // Session 2: 100×5 → 116.667, 100×4 → 113.333, 90×8 → 114 ⇒ best 116.667
    expect(second!.e1rm).toBeCloseTo(116.6667, 3)
    expect(second!.topWeight).toBe(100)
    expect(second!.volume).toBe(500 + 400 + 720) // warm-up excluded
    expect(second!.topReps).toBe(8)
  })

  it('derives cardio totals and pace', () => {
    const s = { ...set(null, null, 0), distance_km: 5, duration_seconds: 1500 }
    const [p] = exerciseSeries([{ date: '2026-10-01', sets: [s] }], 'cardio')
    expect(p!.paceMinPerKm).toBe(5) // 25 min / 5 km
    expect(p!.e1rm).toBeNull()
  })
})

describe('weeks and ranges', () => {
  it('weeks start on Monday', () => {
    expect(weekStart('2026-10-04')).toBe('2026-09-28') // Sunday → previous Monday
    expect(weekStart('2026-10-05')).toBe('2026-10-05') // Monday
    expect(weekStart('2026-10-10')).toBe('2026-10-05') // Saturday
  })

  it('counts working sets per muscle per week', () => {
    const bench = { name: 'Bench', primary_muscle: 'chest', secondary_muscles: ['triceps', 'shoulders'] }
    const row = { name: 'Row', primary_muscle: 'lats', secondary_muscles: ['biceps'] }
    const fly = { name: 'Fly', primary_muscle: 'chest', secondary_muscles: [] }
    const rows = weeklyMuscleSets([
      { date: '2026-10-05', exercise: bench, sets: [set(60, 10, 0, 'warmup'), set(80, 8, 1), set(80, 8, 2)] },
      { date: '2026-10-07', exercise: fly, sets: [set(20, 12, 0)] },
      { date: '2026-10-07', exercise: row, sets: [set(60, 10, 0), set(60, 10, 1)] },
      { date: '2026-10-12', exercise: bench, sets: [set(80, 8, 0)] },
    ])
    // A secondary muscle gets half a set per working set; the week's total counts each set once.
    expect(rows).toEqual([
      {
        week: '2026-10-05',
        counts: { chest: 3, triceps: 1, shoulders: 1, lats: 2, biceps: 1 },
        exercises: {
          chest: [{ name: 'Bench', sets: 2 }, { name: 'Fly', sets: 1 }],
          triceps: [{ name: 'Bench', sets: 1 }],
          shoulders: [{ name: 'Bench', sets: 1 }],
          lats: [{ name: 'Row', sets: 2 }],
          biceps: [{ name: 'Row', sets: 1 }],
        },
        total: 5,
      },
      { week: '2026-10-12', counts: { chest: 1, triceps: 0.5, shoulders: 0.5 }, exercises: { chest: [{ name: 'Bench', sets: 1 }], triceps: [{ name: 'Bench', sets: 0.5 }], shoulders: [{ name: 'Bench', sets: 0.5 }] }, total: 1 },
    ])
  })

  it('counts sessions per week, filling empty weeks', () => {
    expect(weeklySessions(['2026-10-05', '2026-10-07', '2026-10-20'])).toEqual([
      { week: '2026-10-05', sessions: 2 },
      { week: '2026-10-12', sessions: 0 },
      { week: '2026-10-19', sessions: 1 },
    ])
  })

  it('extends to the current week so a quiet spell shows as zeros', () => {
    expect(weeklySessions(['2026-10-05'], '2026-10-21')).toEqual([
      { week: '2026-10-05', sessions: 1 },
      { week: '2026-10-12', sessions: 0 },
      { week: '2026-10-19', sessions: 0 },
    ])
  })

  it('filters by range', () => {
    expect(rangeStart('1M', '2026-10-04')).toBe('2026-09-04')
    expect(rangeStart('1Y', '2026-10-04')).toBe('2025-10-04')
    expect(rangeStart('ALL', '2026-10-04')).toBeNull()
    const pts = [{ date: '2026-06-01' }, { date: '2026-09-10' }]
    expect(inRange(pts, '3M', '2026-10-04')).toEqual([{ date: '2026-09-10' }])
  })
})
