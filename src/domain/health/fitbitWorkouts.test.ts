import { describe, expect, it } from 'vitest'
import {
  fitbitTrainedDates,
  isTraining,
  matchWorkouts,
  type FitbitWorkoutLike,
  type SessionLike,
} from './fitbitWorkouts'

/** A Fitbit workout on 24 Oct in India time, from `start` to `end` (HH:MM, local). */
const fw = (id: string, start: string, end: string, over: Partial<FitbitWorkoutLike> = {}): FitbitWorkoutLike => ({
  id,
  date: '2026-10-24',
  start_time: `2026-10-24T${start}:00+05:30`,
  end_time: `2026-10-24T${end}:00+05:30`,
  active_min: null,
  hidden: false,
  ...over,
})

/** A Delta session on 24 Oct, times in UTC (HH:MM). */
const session = (id: string, start: string, end: string | null): SessionLike => ({
  id,
  started_at: `2026-10-24T${start}:00.000Z`,
  finished_at: end === null ? null : `2026-10-24T${end}:00.000Z`,
})

describe('matchWorkouts', () => {
  it('compares local times with offsets against UTC sessions', () => {
    // 18:00–19:00 IST is 12:30–13:30 UTC.
    const w = [fw('w1', '18:00', '19:00')]
    expect(matchWorkouts(w, [session('s1', '12:30', '13:30')])).toEqual(new Map([['w1', 's1']]))
    // The same clock times read as UTC would not overlap at all.
    expect(matchWorkouts(w, [session('s1', '18:00', '19:00')]).size).toBe(0)
  })

  it('needs half of the shorter one to overlap', () => {
    // A 20-minute walk inside a 90-minute session: the walk is fully covered.
    expect(matchWorkouts([fw('w1', '18:10', '18:30')], [session('s1', '12:30', '14:00')]).size).toBe(1)
    // 30 of 60 minutes overlap: exactly half matches; 29 doesn't.
    expect(matchWorkouts([fw('w1', '18:30', '19:30')], [session('s1', '12:30', '13:30')]).size).toBe(1)
    expect(matchWorkouts([fw('w1', '18:31', '19:31')], [session('s1', '12:30', '13:30')]).size).toBe(0)
  })

  it('pairs one to one, biggest overlap first', () => {
    const workouts = [fw('a', '18:00', '19:00'), fw('b', '18:10', '19:00')]
    // Both overlap s1 (12:40–13:40 UTC) by 50 min: all of b's 50, but only 50 of a's 60 → b wins.
    const sessions = [session('s1', '12:40', '13:40')]
    expect(matchWorkouts(workouts, sessions)).toEqual(new Map([['b', 's1']]))
    // With a second session that suits a, each takes one.
    const two = [...sessions, session('s2', '12:20', '13:20')]
    expect(matchWorkouts(workouts, two)).toEqual(new Map([['b', 's1'], ['a', 's2']]))
  })

  it('never matches a hidden workout or an unfinished session', () => {
    expect(matchWorkouts([fw('w1', '18:00', '19:00', { hidden: true })], [session('s1', '12:30', '13:30')]).size).toBe(0)
    expect(matchWorkouts([fw('w1', '18:00', '19:00')], [session('s1', '12:30', null)]).size).toBe(0)
    expect(matchWorkouts([], []).size).toBe(0)
  })
})

describe('fitbitTrainedDates', () => {
  it('counts visible, unmatched workouts of 20 minutes or more', () => {
    const workouts = [
      fw('long', '07:00', '07:25'),
      fw('short', '08:00', '08:19', { date: '2026-10-25' }),
      fw('active', '09:00', '10:00', { date: '2026-10-26', active_min: 20 }),
      fw('idle', '09:00', '10:00', { date: '2026-10-27', active_min: 12 }),
    ]
    expect(fitbitTrainedDates(workouts, new Map())).toEqual(new Set(['2026-10-24', '2026-10-26']))
  })

  it('leaves out matched and hidden workouts', () => {
    const workouts = [
      fw('matched', '07:00', '08:00'),
      fw('hidden', '09:00', '10:00', { date: '2026-10-25', hidden: true }),
      fw('own', '09:00', '10:00', { date: '2026-10-26' }),
    ]
    expect(fitbitTrainedDates(workouts, new Map([['matched', 's1']]))).toEqual(new Set(['2026-10-26']))
  })
})

describe('isTraining', () => {
  it('drops transport and chores', () => {
    expect(isTraining('WALKING')).toBe(true)
    expect(isTraining('MOTORCYCLE')).toBe(false)
  })
})
