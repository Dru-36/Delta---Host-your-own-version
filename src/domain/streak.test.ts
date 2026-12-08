import { describe, expect, it } from 'vitest'
import { addDays, type LocalDate } from './dates'
import { currentStreak, dayStatuses, longestStreak } from './streak'

const range = (from: LocalDate, to: LocalDate) => {
  const out: LocalDate[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}
const set = (...dates: LocalDate[]) => new Set(dates)
const streaks = (trained: Set<LocalDate>, rested: Set<LocalDate>, today: LocalDate) => {
  const s = dayStatuses(trained, rested, today)
  return { current: currentStreak(s, today), longest: longestStreak(s) }
}

// 2026-10-05 is a Monday.
describe('streak', () => {
  it('has no history and no streak with nothing logged', () => {
    const s = dayStatuses(set(), set(), '2026-10-10')
    expect(s.size).toBe(0)
    expect(currentStreak(s, '2026-10-10')).toBe(0)
    expect(longestStreak(s)).toBe(0)
  })

  it('starts history at the first trained or rested day', () => {
    const s = dayStatuses(set('2026-10-07'), set(), '2026-10-08')
    expect([...s]).toEqual([['2026-10-07', 'trained'], ['2026-10-08', 'open']])
  })

  it('caps rest at two days per Monday-to-Sunday week', () => {
    const s = dayStatuses(set('2026-10-05'), set('2026-10-06', '2026-10-07', '2026-10-08', '2026-10-12'), '2026-10-13')
    expect(s.get('2026-10-06')).toBe('rest')
    expect(s.get('2026-10-07')).toBe('rest')
    expect(s.get('2026-10-08')).toBe('freeze') // third rest of the week
    expect(s.get('2026-10-12')).toBe('rest') // a new week
  })

  it('lets training win over rest on the same day, without using the cap', () => {
    const s = dayStatuses(set('2026-10-05'), set('2026-10-05', '2026-10-06', '2026-10-07'), '2026-10-08')
    expect(s.get('2026-10-05')).toBe('trained')
    expect(s.get('2026-10-06')).toBe('rest')
    expect(s.get('2026-10-07')).toBe('rest')
  })

  it('freezes the first two misses of a month and breaks on the third', () => {
    const trained = set('2026-10-01', '2026-10-03', '2026-10-05', '2026-10-07', '2026-10-08')
    const s = dayStatuses(trained, set(), '2026-10-08')
    expect(s.get('2026-10-02')).toBe('freeze')
    expect(s.get('2026-10-04')).toBe('freeze')
    expect(s.get('2026-10-06')).toBe('missed')
    expect(currentStreak(s, '2026-10-08')).toBe(2)
    expect(longestStreak(s)).toBe(5)
  })

  it('resets freezes at a month boundary inside a run', () => {
    const trained = set(...range('2026-09-25', '2026-10-06').filter((d) => !['2026-09-27', '2026-09-29', '2026-10-01', '2026-10-03'].includes(d)))
    const s = dayStatuses(trained, set(), '2026-10-06')
    expect(['2026-09-27', '2026-09-29', '2026-10-01', '2026-10-03'].map((d) => s.get(d))).toEqual(['freeze', 'freeze', 'freeze', 'freeze'])
    expect(currentStreak(s, '2026-10-06')).toBe(12)
  })

  it('keeps the run through an open today without counting it', () => {
    expect(streaks(set('2026-10-05', '2026-10-06'), set(), '2026-10-07')).toEqual({ current: 2, longest: 2 })
  })

  it('counts today once trained or rested', () => {
    expect(streaks(set('2026-10-05', '2026-10-06', '2026-10-07'), set(), '2026-10-07').current).toBe(3)
    expect(streaks(set('2026-10-05', '2026-10-06'), set('2026-10-07'), '2026-10-07').current).toBe(3)
  })

  it('counts freezes inside a run but never lets them start one', () => {
    // Trained once, nothing since: the freeze carries the run.
    expect(streaks(set('2026-10-01'), set(), '2026-10-03').current).toBe(2)
    // Freezes spent, then a miss: the streak is gone.
    expect(streaks(set('2026-10-01'), set(), '2026-10-05').current).toBe(0)
    // A miss at the end of September, then two frozen days before training: only training counts.
    const s = dayStatuses(set('2026-09-01', '2026-10-03'), set(), '2026-10-03')
    expect(s.get('2026-09-30')).toBe('missed')
    expect(s.get('2026-10-01')).toBe('freeze')
    expect(currentStreak(s, '2026-10-03')).toBe(1)
  })

  it('finds the longest streak across a break', () => {
    const trained = set(...range('2026-10-01', '2026-10-10'), ...range('2026-10-14', '2026-10-16'))
    // Oct 11 and 12 are frozen, Oct 13 is missed.
    expect(streaks(trained, set(), '2026-10-16')).toEqual({ current: 3, longest: 12 })
  })

  it('ignores logged days after today', () => {
    expect(dayStatuses(set('2026-10-09'), set(), '2026-10-08').size).toBe(0)
  })
})
