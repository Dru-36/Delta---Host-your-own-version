import { expect, it } from 'vitest'
import { dailyIntake, targetOn, weeklyAverages } from './series'

const e = (date: string, kcal: number, p = 0, c = 0, f = 0) => ({ date, kcal, protein_g: p, carb_g: c, fat_g: f })

it('dailyIntake sums entries per day, oldest first', () => {
  expect(dailyIntake([e('2026-10-06', 500, 30), e('2026-10-05', 800, 20), e('2026-10-06', 300, 10)])).toEqual([
    e('2026-10-05', 800, 20),
    e('2026-10-06', 800, 40),
  ])
})

it('weeklyAverages divides by the days with food logged, in Monday weeks', () => {
  // Mon 5 Oct and Wed 7 Oct (one week), Mon 12 Oct (next week)
  const days = dailyIntake([e('2026-10-05', 2000, 100, 250, 60), e('2026-10-07', 3000, 140, 350, 80), e('2026-10-12', 2500, 120, 300, 70)])
  expect(weeklyAverages(days)).toEqual([
    { week: '2026-10-05', days: 2, kcal: 2500, protein_g: 120, carb_g: 300, fat_g: 70 },
    { week: '2026-10-12', days: 1, kcal: 2500, protein_g: 120, carb_g: 300, fat_g: 70 },
  ])
  // Sunday 11 Oct still belongs to the week of Monday 5 Oct.
  expect(weeklyAverages(dailyIntake([e('2026-10-11', 1000)]))[0]!.week).toBe('2026-10-05')
})

it('targetOn picks the latest target effective on or before the date', () => {
  const ts = [{ effective_date: '2026-10-01', kcal: 2740 }, { effective_date: '2026-10-09', kcal: 2690 }]
  expect(targetOn(ts, '2026-09-30')).toBeNull()
  expect(targetOn(ts, '2026-10-08')!.kcal).toBe(2740)
  expect(targetOn(ts, '2026-10-09')!.kcal).toBe(2690)
})
