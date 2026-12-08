import { describe, expect, it } from 'vitest'
import { shiftDate } from './days'
import { regularityFor, sleepRegularityIndex, sriConsistency } from './sleepRegularity'
import { blankDay } from './testDays'
import type { HealthDayInput } from './types'

const END = '2026-10-25'

/** A week of nights ending on END; `night(k)` gives [bed, wake] as 'HH:MM' with bed on the previous day. */
function week(night: (k: number) => [string, string] | null, offset = '+01:00'): HealthDayInput[] {
  return Array.from({ length: 7 }, (_, k) => {
    const date = shiftDate(END, k - 6)
    const n = night(k)
    if (!n) return blankDay(date)
    const [bed, wake] = n
    const bedDate = bed >= '12:00' ? shiftDate(date, -1) : date
    return blankDay(date, {
      sleep_start: `${bedDate}T${bed}:00${offset}`,
      sleep_end: `${date}T${wake}:00${offset}`,
    })
  })
}

describe('sleep regularity index', () => {
  it('is 100 for the same schedule every night', () => {
    const r = regularityFor(
      week(() => ['23:00', '07:00']),
      END,
    )!
    expect(r.sri).toBeCloseTo(100, 9)
    expect(r.coveredDays).toBe(7)
    expect(sriConsistency(r)).toBeCloseTo(1, 9)
  })

  it('is below zero for nights 12 hours apart on alternate days, shown as 0', () => {
    // Phillips' worked case: P(same) = 1/3 → SRI = −33.3.
    const iv = (d: number, h: number) => ({
      start: d * 1440 + h * 60,
      end: d * 1440 + (h + 8) * 60,
    })
    const sessions = Array.from({ length: 7 }, (_, d) => (d % 2 ? iv(d, 12) : iv(d, 0)))
    expect(sleepRegularityIndex(sessions, 0, Array(7).fill(true))).toBeCloseTo(-33.33, 1)
  })

  it('scores a regular week above an irregular one', () => {
    const regular = regularityFor(
      week(() => ['23:00', '07:00']),
      END,
    )!.sri
    const weekendShift = regularityFor(
      week((k) => (k === 5 || k === 6 ? ['01:00', '09:00'] : ['23:00', '07:00'])),
      END,
    )!.sri
    const beds = ['21:00', '03:00', '23:30', '02:00', '20:30', '04:00', '22:00']
    const wakes = ['05:00', '11:00', '07:30', '10:00', '04:30', '11:30', '06:00']
    const chaotic = regularityFor(
      week((k) => [beds[k]!, wakes[k]!]),
      END,
    )!.sri
    expect(weekendShift).toBeLessThan(regular)
    expect(weekendShift).toBeGreaterThan(85)
    expect(chaotic).toBeLessThan(weekendShift)
    expect(chaotic).toBeLessThan(70)
  })

  it('skips the pairs of a day without a sleep session rather than reading it as a night awake', () => {
    const r = regularityFor(
      week((k) => (k === 3 ? null : ['23:00', '07:00'])),
      END,
    )!
    expect(r.sri).toBeCloseTo(100, 9)
    expect(r.coveredDays).toBe(6)
  })

  it('needs at least 5 nights in the week', () => {
    expect(
      regularityFor(
        week((k) => (k < 3 ? null : ['23:00', '07:00'])),
        END,
      ),
    ).toBeNull()
    expect(regularityFor([], END)).toBeNull()
  })

  it('reads times on their own wall clock, whatever the offset', () => {
    const a = regularityFor(
      week((k) => (k % 2 ? ['23:00', '07:00'] : ['00:00', '08:00']), '+01:00'),
      END,
    )!.sri
    const b = regularityFor(
      week((k) => (k % 2 ? ['23:00', '07:00'] : ['00:00', '08:00']), 'Z'),
      END,
    )!.sri
    expect(a).toBeCloseTo(b, 9)
    expect(a).toBeLessThan(100)
  })
})
