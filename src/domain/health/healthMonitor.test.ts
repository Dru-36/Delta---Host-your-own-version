import { describe, expect, it } from 'vitest'
import { allBaselines } from './baselines'
import { byDate } from './days'
import { healthMonitor } from './healthMonitor'
import { blankDay, typicalDay, typicalDays } from './testDays'
import type { HealthDayInput } from './types'

const END = '2026-10-25'
const monitor = (days: HealthDayInput[]) => {
  const map = byDate(days)
  return healthMonitor(map.get(END) ?? null, allBaselines(map, END))
}
const vital = (r: ReturnType<typeof monitor>, key: string) => r.vitals.find((v) => v.key === key)!

describe('health monitor', () => {
  it('shows 5 of 5 on an ordinary night', () => {
    const r = monitor(typicalDays(END, 40))
    expect(r).toMatchObject({ inRange: 5, flagged: 0, measured: 5 })
    expect(r.vitals.map((v) => v.key)).toEqual([
      'restingHr',
      'hrv',
      'breathing',
      'spo2',
      'skinTemp',
    ])
  })

  it('flags vitals outside baseline ± 2σ, with HRV’s range taken on ln(ms)', () => {
    const r = monitor(
      typicalDays(END, 40, (i) =>
        i === 39 ? { resting_hr: 64, hrv_ms: 30, breathing_rate: 16.5 } : {},
      ),
    )
    expect(vital(r, 'restingHr').status).toBe('high')
    expect(vital(r, 'hrv').status).toBe('low')
    expect(vital(r, 'breathing').status).toBe('high')
    expect(r).toMatchObject({ inRange: 2, flagged: 3 })
    // ln range → asymmetric in ms around ~50.
    const { low, high } = vital(r, 'hrv').range!
    expect(high - 50).toBeGreaterThan(50 - low)
    expect(vital(r, 'hrv').rangeSource).toBe('baseline')
  })

  it('floors SpO2 at 95 % and never flags it high', () => {
    const wide = typicalDays(END, 40, (i) => ({ spo2_pct: i === 39 ? 94 : i % 2 ? 92 : 98 }))
    const spo2 = vital(monitor(wide), 'spo2')
    expect(spo2.range!.low).toBe(95)
    expect(spo2.range!.high).toBe(100)
    expect(spo2.status).toBe('low')
    expect(
      vital(monitor(typicalDays(END, 40, (i) => (i === 39 ? { spo2_pct: 100 } : {}))), 'spo2')
        .status,
    ).toBe('in_range')
  })

  it('reads skin temperature against Google’s baseline, with ± 2 × Google’s SD as the range', () => {
    const r = monitor(
      typicalDays(END, 40, (i) =>
        i === 39 ? { skin_temp_c: 34.0, skin_temp_baseline_c: 33.5, skin_temp_sd_c: 0.2 } : {},
      ),
    )
    const skin = vital(r, 'skinTemp')
    expect(skin).toMatchObject({
      rangeSource: 'google',
      status: 'high',
      range: { low: -0.4, high: 0.4 },
    })
    expect(skin.value).toBeCloseTo(0.5, 9)
  })

  it('falls back to our own skin baseline when Google sends none', () => {
    const r = monitor(
      typicalDays(END, 40, () => ({ skin_temp_baseline_c: null, skin_temp_sd_c: null })),
    )
    expect(vital(r, 'skinTemp')).toMatchObject({ rangeSource: 'baseline', status: 'in_range' })
  })

  it('shows no data, not out of range, for a missing value or a baseline under 4 nights', () => {
    const fresh = monitor([
      typicalDay('2026-10-23', 0),
      typicalDay('2026-10-24', 1),
      typicalDay(END, 2),
    ])
    expect(vital(fresh, 'restingHr')).toMatchObject({ status: 'no_data', range: null })
    expect(vital(fresh, 'skinTemp').status).toBe('in_range') // Google's range needs no history
    expect(fresh.flagged).toBe(0)
    const empty = monitor([...typicalDays('2026-10-24', 30), blankDay(END)])
    expect(empty).toMatchObject({ inRange: 0, flagged: 0, measured: 0 })
  })
})
