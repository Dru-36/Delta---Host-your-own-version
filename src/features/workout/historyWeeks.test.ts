import { expect, it } from 'vitest'
import { shortDate } from '../../domain/dates'
import type { FitbitWorkout } from '../../db/types'
import { groupByWeek, mergeHistory } from './historyWeeks'

const at = (iso: string) => ({ session: { started_at: iso } })

it('groups newest-first workouts into Monday-first weeks, naming this week and last', () => {
  // Monday 26 Oct 2026 is today.
  const weeks = groupByWeek(
    [at('2026-10-26T18:00:00'), at('2026-10-25T10:00:00'), at('2026-10-20T18:00:00'), at('2026-10-14T18:00:00'), at('2026-10-12T07:00:00')],
    '2026-10-26',
  )
  expect(weeks.map((w) => [w.label, w.items.length])).toEqual([
    ['This week', 1],
    ['Last week', 2],
    [`${shortDate('2026-10-12')} – ${shortDate('2026-10-18')}`, 2],
  ])
  expect(groupByWeek([], '2026-10-26')).toEqual([])
})

const fw = (id: string, start: string, end: string, extra: Partial<FitbitWorkout> = {}) =>
  ({ id, date: start.slice(0, 10), start_time: start, end_time: end, avg_hr: 118, hidden: false, ...extra }) as FitbitWorkout
const sess = (id: string, startedAt: string, finishedAt: string) => ({ session: { id, started_at: startedAt, finished_at: finishedAt } })

it('merges unmatched Fitbit workouts into History and folds matched ones into their session', () => {
  const sessions = [sess('s1', '2026-10-28T12:35:00Z', '2026-10-28T13:27:00Z'), sess('s0', '2026-10-26T12:00:00Z', '2026-10-26T13:00:00Z')]
  const merged = mergeHistory(sessions, [
    fw('walk', '2026-10-28T07:10:00+01:00', '2026-10-28T07:48:00+01:00'),
    fw('pull', '2026-10-28T13:40:00+01:00', '2026-10-28T14:30:00+01:00', { avg_hr: 124 }),
    fw('gone', '2026-10-27T07:00:00+01:00', '2026-10-27T07:30:00+01:00', { hidden: true }),
  ])
  expect(merged.map((e) => (e.kind === 'fitbit' ? e.workout.id : e.summary.session.id))).toEqual(['s1', 'walk', 's0'])
  const s1 = merged.find((e) => e.kind === 'session' && e.summary.session.id === 's1')
  expect(s1?.kind === 'session' && s1.avgHr).toBe(124)
})
