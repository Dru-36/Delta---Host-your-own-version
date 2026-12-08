import { describe, expect, it } from 'vitest'
import type { FitbitWorkout } from '../../db/types'
import { energyDay } from '../../domain/health/energy'
import { balanceWords, energyMode, energySpoken, kcalText, sideScale, splitFitbit, weekLayout, weekScale, workoutKcalByDate, workoutSubline } from './energyView'

const w = (o: Partial<FitbitWorkout>): FitbitWorkout =>
  ({
    id: 'w1', date: '2026-10-28', start_time: '2026-10-28T08:00:00+00:00', end_time: '2026-10-28T08:38:00+00:00',
    active_min: 36, avg_hr: 118.4, kcal: 212, hidden: false, ...o,
  }) as FitbitWorkout

const day = (cal: number | null, inn: number | null, date = '2026-10-27') =>
  energyDay({ date, calories_total: cal, calories_active: cal == null ? null : 900, calories_in: inn } as never, date, 400, '2026-10-28')

describe('energy view helpers', () => {
  it('groups thousands the same everywhere', () => {
    expect(kcalText(2610)).toBe('2,610')
    expect(kcalText(-470.4)).toBe('470')
  })

  it('sums only visible workout kcal per date', () => {
    expect(workoutKcalByDate([w({}), w({ id: 'w2', kcal: 100 }), w({ id: 'w3', hidden: true, kcal: 999 }), w({ id: 'w4', kcal: null })])).toEqual({ '2026-10-28': 312 })
  })

  it('writes a sub-line and leaves out what is missing', () => {
    expect(workoutSubline(w({}))).toBe('38 min · 118 bpm avg · 212 kcal')
    expect(workoutSubline(w({ avg_hr: null, kcal: null }))).toBe('38 min')
  })

  it('keeps unmatched workouts as rows and lends a matched session its bpm', () => {
    const session = { id: 's1', started_at: '2026-10-28T08:05:00Z', finished_at: '2026-10-28T08:35:00Z' }
    const lone = w({ id: 'w2', start_time: '2026-10-28T18:00:00+00:00', end_time: '2026-10-28T18:30:00+00:00' })
    const hidden = w({ id: 'w3', hidden: true })
    const { extra, bpmBySession } = splitFitbit([w({}), lone, hidden], [session])
    expect(extra.map((x) => x.id)).toEqual(['w2'])
    expect(bpmBySession.get('s1')).toBe(118)
  })

  it('picks what the card shows', () => {
    expect(energyMode(day(2610, 2140), false)).toBe('full')
    expect(energyMode(day(2610, null), false)).toBe('food-off')
    expect(energyMode(day(2610, null), true)).toBe('no-log')
    expect(energyMode(day(2610, null), undefined)).toBe('pending')
    expect(energyMode(day(null, 1800), true)).toBe('eaten-only')
    expect(energyMode(day(null, null), true)).toBe('none')
  })

  it('says the balance in words and for a screen reader', () => {
    expect(balanceWords(-470)).toEqual({ n: '470', word: 'under', signed: '−470' })
    expect(balanceWords(120).signed).toBe('+120')
    expect(balanceWords(0).word).toBe('even')
    const d = energyDay({ date: '2026-10-28', calories_total: 2610, calories_active: 800, calories_in: 2140 } as never, '2026-10-28', 0, '2026-10-28')
    expect(energySpoken(d, 'full')).toBe('Energy: 2,140 eaten, 2,610 burned so far, 470 under')
  })

  it('scales bars to fit', () => {
    const days = [day(2600, 2000, '2026-10-26'), day(2000, 3600, '2026-10-27')]
    expect(weekScale(days, 46, 84)).toBeCloseTo(46 / 1600)
    expect(weekScale([day(2000, 1900)], 46, 84)).toBe(0.05)
    expect(sideScale(days)).toBe(3600)
  })

  it('sizes the half above zero to at least 15% of the biggest deficit', () => {
    const allUnder = [day(2600, 2000, '2026-10-26')] // 600 under
    const l = weekLayout(allUnder, 150, 26)
    expect(l.px).toBe(0.05)
    expect(l.zero).toBe(Math.round(90 * 0.05))
    const mixed = weekLayout([day(2600, 2000, '2026-10-26'), day(2000, 3600, '2026-10-27')], 150, 26)
    expect(mixed.zero).toBeGreaterThan(l.zero)
    expect(weekLayout([], 150, 26)).toEqual({ zero: 50, px: 0.05 })
  })
})
