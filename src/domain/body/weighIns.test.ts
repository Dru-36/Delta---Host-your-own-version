import { expect, it } from 'vitest'
import { mergeScaleWeighIns } from './weighIns'

it('lets a typed weigh-in win its date and fills the rest from the scale, oldest first', () => {
  const typed = [
    { date: '2026-10-25', kg: 80.2 },
    { date: '2026-10-22', kg: 80.6 },
  ]
  const scale = [
    { date: '2026-10-25', kg: 79.9 },
    { date: '2026-10-23', kg: 80.4 },
    { date: '2026-10-26', kg: 80.1 },
    { date: '2026-10-27', kg: null },
  ]
  expect(mergeScaleWeighIns(typed, scale)).toEqual([
    { date: '2026-10-22', kg: 80.6 },
    { date: '2026-10-23', kg: 80.4, source: 'scale' },
    { date: '2026-10-25', kg: 80.2 },
    { date: '2026-10-26', kg: 80.1, source: 'scale' },
  ])
})

it('works with either side empty and skips empty scale readings', () => {
  expect(mergeScaleWeighIns([], [])).toEqual([])
  expect(mergeScaleWeighIns([{ date: '2026-10-22', kg: 80 }], [])).toEqual([{ date: '2026-10-22', kg: 80 }])
  expect(mergeScaleWeighIns([], [{ date: '2026-10-22', kg: 0 }])).toEqual([])
})
