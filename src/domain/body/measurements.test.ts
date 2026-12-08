import { expect, it } from 'vitest'
import { latestBySite, seriesChange, siteSeries } from './measurements'

const rows = [
  { date: '2026-10-20', site: 'waist', cm: 84 },
  { date: '2026-09-01', site: 'waist', cm: 86.5 },
  { date: '2026-10-01', site: 'waist', cm: 85 },
  { date: '2026-10-01', site: 'chest', cm: 102 },
]

it('takes each site’s most recent reading', () => {
  expect(latestBySite(rows)).toEqual(new Map([['waist', { date: '2026-10-20', cm: 84 }], ['chest', { date: '2026-10-01', cm: 102 }]]))
})

it('gives a site’s readings in range, oldest first, and their change', () => {
  const waist = siteSeries(rows, 'waist', '2026-09-15')
  expect(waist).toEqual([{ date: '2026-10-01', value: 85 }, { date: '2026-10-20', value: 84 }])
  expect(seriesChange(waist)).toBe(-1)
  expect(seriesChange(siteSeries(rows, 'waist', null))).toBe(-2.5)
  expect(seriesChange(siteSeries(rows, 'chest', null))).toBeNull()
})
