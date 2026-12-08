import { describe, expect, it } from 'vitest'
import { rollingMean } from './rolling'

const p = (date: string, value: number) => ({ date, value })

describe('rollingMean', () => {
  it('averages the trailing 7 calendar days once 3 readings are in', () => {
    const pts = [p('2026-10-01', 10), p('2026-10-02', 20), p('2026-10-03', 30), p('2026-10-04', 40)]
    expect(rollingMean(pts).map((r) => r.mean)).toEqual([null, null, 20, 25])
  })

  it('drops days that fall out of the window, by date, not by position', () => {
    // After a gap: the 8th's window is the 2nd to the 8th (20, 30, 40); the 9th's is the 3rd to the 9th (30, 40, 50).
    const pts = [p('2026-10-01', 10), p('2026-10-02', 20), p('2026-10-03', 30), p('2026-10-08', 40), p('2026-10-09', 50)]
    expect(rollingMean(pts).map((r) => r.mean)).toEqual([null, null, 20, 30, 40])
  })

  it('works across a month end, and is null with too few readings', () => {
    const pts = [p('2026-09-29', 1), p('2026-09-30', 2), p('2026-10-01', 3), p('2026-10-07', 4)]
    expect(rollingMean(pts).map((r) => r.mean)).toEqual([null, null, 2, null])
    expect(rollingMean([])).toEqual([])
  })
})

