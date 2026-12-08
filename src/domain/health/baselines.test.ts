import { describe, expect, it } from 'vitest'
import {
  computeStatus,
  foldHistory,
  isUsable,
  sigma,
  signalBaseline,
  skinTempDeviation,
  update,
  zScore,
} from './baselines'
import { SIGNALS } from './config'
import { byDate } from './days'
import { blankDay, typicalDays } from './testDays'

const repeat = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i))

describe('baselines', () => {
  it('moves through calibrating, provisional and trusted, and goes stale after 14 empty nights', () => {
    expect(computeStatus(3, 0)).toBe('calibrating')
    expect(computeStatus(4, 0)).toBe('provisional')
    expect(computeStatus(14, 0)).toBe('trusted')
    const s = foldHistory([...repeat(20, () => 55), ...repeat(15, () => null)], SIGNALS.restingHr)
    expect(s.status).toBe('stale')
    expect(isUsable(s)).toBe(false)
  })

  it('z-scores HRV on ln(ms), so the same relative drop reads the same at 25 ms and at 100 ms', () => {
    const low = foldHistory(
      repeat(40, (i) => Math.log(25 * (1 + 0.15 * Math.sin(i * 2.4)))),
      SIGNALS.hrvLn,
    )
    const high = foldHistory(
      repeat(40, (i) => Math.log(100 * (1 + 0.15 * Math.sin(i * 2.4)))),
      SIGNALS.hrvLn,
    )
    const zLow = zScore(Math.log(25 * 0.8), low)
    const zHigh = zScore(Math.log(100 * 0.8), high)
    expect(zLow).toBeLessThan(-1)
    expect(zLow).toBeCloseTo(zHigh, 6)
  })

  it('floors spreads, so a quiet month cannot turn a 1 bpm or 0.4 breath change into a large z', () => {
    const rhr = foldHistory(
      repeat(30, () => 55),
      SIGNALS.restingHr,
    )
    expect(sigma(rhr)).toBeCloseTo(2.0, 1)
    expect(zScore(56, rhr)).toBeCloseTo(0.5, 1)

    const resp = foldHistory(
      repeat(30, () => 14),
      SIGNALS.breathing,
    )
    expect(sigma(resp)).toBeCloseTo(0.5, 1)
    expect(zScore(14.4, resp)).toBeLessThan(1)

    const hrv = foldHistory(
      repeat(30, () => Math.log(50)),
      SIGNALS.hrvLn,
    )
    expect(sigma(hrv)).toBeCloseTo(0.1, 2) // σ ≥ ~10 % of HRV
  })

  it('re-seeds after 3 consecutive outliers on the same side, instead of freezing after a level shift', () => {
    let s = foldHistory(
      repeat(30, () => 50),
      SIGNALS.restingHr,
    )
    s = update(s, 70, SIGNALS.restingHr)
    s = update(s, 71, SIGNALS.restingHr)
    expect(s.baseline).toBeCloseTo(50, 5) // two outliers seen, not folded
    expect(s.rejectRun).toEqual([70, 71])
    expect(s.status).toBe('trusted')
    s = update(s, 70, SIGNALS.restingHr)
    expect(s.reseeds).toBe(1)
    expect(s.baseline).toBe(70)
    expect(s.rejectRun).toEqual([])
    // The new level now folds normally.
    s = update(s, 72, SIGNALS.restingHr)
    expect(s.baseline).toBeGreaterThan(70)
    expect(s.baseline).toBeLessThan(72)
  })

  it('does not re-seed on outliers that alternate sides, or that an accepted night interrupts', () => {
    let s = foldHistory(
      repeat(30, () => 50),
      SIGNALS.restingHr,
    )
    for (const v of [70, 30, 70]) s = update(s, v, SIGNALS.restingHr)
    expect(s.reseeds).toBe(0)
    expect(s.baseline).toBeCloseTo(50, 5)
    s = foldHistory(
      repeat(30, () => 50),
      SIGNALS.restingHr,
    )
    for (const v of [70, 70, 51, 70]) s = update(s, v, SIGNALS.restingHr)
    expect(s.reseeds).toBe(0)
    expect(s.rejectRun).toEqual([70])
  })

  it('skips implausible values and keeps the young regime fast', () => {
    const s = foldHistory([55, 300, null, 56], SIGNALS.restingHr)
    expect(s.nValid).toBe(2)
    expect(s.nightsSinceUpdate).toBe(0)
  })

  it('builds a baseline from the nights before the scored date only', () => {
    const days = typicalDays('2026-10-20', 20, (i) => ({ resting_hr: i === 19 ? 90 : 55 }))
    const s = signalBaseline(byDate(days), '2026-10-20', 'restingHr')
    expect(s.nValid).toBe(19)
    expect(s.baseline).toBeCloseTo(55, 5)
  })

  it('takes skin temperature against Google’s baseline and 30-night SD, floored at 0.1 °C', () => {
    const own = foldHistory(
      repeat(20, () => 33),
      SIGNALS.skinTemp,
    )
    expect(
      skinTempDeviation(
        blankDay('2026-10-20', {
          skin_temp_c: 33.6,
          skin_temp_baseline_c: 33.2,
          skin_temp_sd_c: 0.2,
        }),
        own,
      ),
    ).toEqual({
      dev: expect.closeTo(0.4, 6),
      sigma: 0.2,
      source: 'google',
    })
    expect(
      skinTempDeviation(
        blankDay('2026-10-20', {
          skin_temp_c: 33.6,
          skin_temp_baseline_c: 33.2,
          skin_temp_sd_c: 0.01,
        }),
        own,
      )?.sigma,
    ).toBe(0.1)
    // No Google baseline: our own.
    const fallback = skinTempDeviation(blankDay('2026-10-20', { skin_temp_c: 33.3 }), own)
    expect(fallback?.source).toBe('baseline')
    expect(fallback?.dev).toBeCloseTo(0.3, 6)
    expect(skinTempDeviation(blankDay('2026-10-20'), own)).toBeNull()
  })
})
