import { describe, expect, it } from 'vitest'
import {
  binIntoGoogleZones,
  dayStrain,
  edwardsWeight,
  pulseMinuteStrain,
  trimpToStrain,
  zoneMinutes,
  zoneTrimp,
} from './strain'
import { blankDay } from './testDays'

const REST = 55
const MAX = 185
/** bpm at a %HRR. */
const bpm = (pct: number) => REST + (pct / 100) * (MAX - REST)
/** `minutes` readings sweeping evenly from one %HRR to another. */
const sweep = (from: number, to: number, minutes: number) =>
  Array.from({ length: minutes }, (_, i) => bpm(from + ((to - from) * (i + 0.5)) / minutes))
const steady = (pct: number, minutes: number) => Array.from({ length: minutes }, () => bpm(pct))
/** A whole day: resting minutes around 12–30 % HRR plus the sessions. */
const day = (...sessions: number[][]) => {
  const active = sessions.flat()
  return [...Array.from({ length: 1440 - active.length }, (_, i) => bpm(12 + (i % 19))), ...active]
}

/** Our strain from the day's minutes as Google would report them in its four zones. */
const zoneStrain = (minutes: number[]) =>
  trimpToStrain(zoneTrimp(binIntoGoogleZones(minutes, REST, MAX)))
const pulseStrain = (minutes: number[]) => pulseMinuteStrain(minutes, REST, MAX)

describe('strain from zone minutes', () => {
  it('reads the zones from the row, null without any', () => {
    expect(zoneMinutes(blankDay('2026-10-20'))).toBeNull()
    expect(zoneMinutes(blankDay('2026-10-20', { zone_vigorous_min: 20 }))).toEqual({
      light: 0,
      moderate: 0,
      vigorous: 20,
      peak: 0,
    })
    expect(dayStrain(blankDay('2026-10-20'))).toBeNull()
  })

  it('maps onto 0–21 with Pulse’s log map: 0 at rest, 21 for a day in the top zone', () => {
    expect(trimpToStrain(0)).toBe(0)
    expect(trimpToStrain(7200)).toBe(21)
    expect(trimpToStrain(1e9)).toBe(21)
    expect(trimpToStrain(100)).toBeCloseTo((21 * Math.log(101)) / Math.log(7201), 2)
  })

  it('is monotonic in every zone and weighs harder zones more per minute', () => {
    let last = -1
    for (let m = 0; m <= 600; m += 15) {
      const s = dayStrain(
        blankDay('2026-10-20', {
          zone_moderate_min: m,
          zone_vigorous_min: m / 2,
          zone_peak_min: m / 10,
        }),
      )!.strain
      expect(s).toBeGreaterThanOrEqual(last)
      expect(s).toBeLessThanOrEqual(21)
      last = s
    }
    const perMinute = (
      z: 'zone_light_min' | 'zone_moderate_min' | 'zone_vigorous_min' | 'zone_peak_min',
    ) => dayStrain(blankDay('2026-10-20', { [z]: 30 }))!.strain
    expect(perMinute('zone_light_min')).toBe(0) // light weighs nothing, as below Pulse's 50 % HRR
    expect(perMinute('zone_moderate_min')).toBeLessThan(perMinute('zone_vigorous_min'))
    expect(perMinute('zone_vigorous_min')).toBeLessThan(perMinute('zone_peak_min'))
  })

  it('matches Pulse’s minute-level strain on sessions that sweep through the zones', () => {
    const cases = {
      intervals: day(sweep(50, 95, 15), sweep(95, 50, 15), sweep(50, 95, 15)),
      tempoRun: day(sweep(60, 85, 60)),
      easySpin: day(sweep(40, 60, 40)),
      longRide: day(sweep(40, 85, 150)),
      liftingAndWalk: day(sweep(40, 75, 50), sweep(40, 55, 40)),
      restDay: day(),
    }
    for (const [name, minutes] of Object.entries(cases)) {
      const ours = zoneStrain(minutes)
      const pulse = pulseStrain(minutes)
      expect(Math.abs(ours - pulse), `${name}: ours ${ours}, Pulse ${pulse}`).toBeLessThanOrEqual(
        0.6,
      )
    }
  })

  it('keeps the same order of days as Pulse', () => {
    const days = [
      day(),
      day(sweep(40, 60, 30)),
      day(sweep(60, 85, 45)),
      day(sweep(50, 95, 60)),
      day(sweep(40, 85, 150)),
    ]
    const ours = days.map(zoneStrain)
    const pulse = days.map(pulseStrain)
    expect([...ours].sort((a, b) => a - b)).toEqual(ours)
    expect([...pulse].sort((a, b) => a - b)).toEqual(pulse)
  })

  it('diverges by at most one Edwards step a minute on a steady effort at a zone edge (documented limit)', () => {
    for (const pct of [42, 48, 55, 62, 78, 84, 87, 95]) {
      const minutes = day(steady(pct, 60))
      const oursTrimp = zoneTrimp(binIntoGoogleZones(minutes, REST, MAX))
      const pulseTrimp = minutes.reduce(
        (a, b) => a + edwardsWeight(((b - REST) / (MAX - REST)) * 100),
        0,
      )
      expect(Math.abs(oursTrimp - pulseTrimp)).toBeLessThanOrEqual(60 * 1.2)
    }
    // The worst case in strain points: an hour at 45 % HRR.
    expect(pulseStrain(day(steady(45, 60)))).toBe(0)
    expect(zoneStrain(day(steady(45, 60)))).toBeCloseTo(8.1, 1)
  })
})
