import { describe, expect, it } from 'vitest'
import { bodyFatNow } from './bodyFat'

describe('bodyFatNow', () => {
  it('is null without a reading in the last 30 days', () => {
    expect(bodyFatNow([], '2026-11-15')).toBeNull()
    expect(bodyFatNow([{ date: '2026-10-15', pct: 18 }], '2026-11-15')).toBeNull()
  })

  it('takes the latest reading on or before the date, ignoring later ones', () => {
    const r = bodyFatNow(
      [
        { date: '2026-11-10', pct: 18.24 },
        { date: '2026-11-16', pct: 17.5 },
      ],
      '2026-11-15',
    )
    expect(r).toEqual({ pct: 18.2, date: '2026-11-10', change: null })
  })

  it('compares with the latest reading 25–35 days before the latest one', () => {
    const r = bodyFatNow(
      [
        { date: '2026-10-08', pct: 19.1 },
        { date: '2026-10-14', pct: 18.6 },
        { date: '2026-10-25', pct: 18.4 },
        { date: '2026-11-14', pct: 18.2 },
      ],
      '2026-11-15',
    )
    expect(r?.change).toBe(-0.4)
  })

  it('has no change without a reading about a month earlier', () => {
    const r = bodyFatNow(
      [
        { date: '2026-11-01', pct: 18.6 },
        { date: '2026-11-14', pct: 18.2 },
      ],
      '2026-11-15',
    )
    expect(r?.change).toBeNull()
  })

  it('reads tiny moves as no change and skips implausible values', () => {
    const r = bodyFatNow(
      [
        { date: '2026-10-15', pct: 18.22 },
        { date: '2026-11-13', pct: 0 },
        { date: '2026-11-14', pct: 18.2 },
      ],
      '2026-11-15',
    )
    expect(r).toEqual({ pct: 18.2, date: '2026-11-14', change: 0 })
  })
})
