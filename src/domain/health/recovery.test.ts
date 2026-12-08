import { describe, expect, it } from 'vitest'
import { foldHistory } from './baselines'
import { RECOVERY, SIGNALS } from './config'
import {
  compositeZ,
  logisticScore,
  recovery,
  recoveryBand,
  recoveryDrivers,
  recoveryTerms,
  type RecoveryBaselines,
  type RecoveryNight,
} from './recovery'

const repeat = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i))

/** Steady baselines: HRV 50 ms (σ ≈ 10 %), RHR 55 (σ ≈ 2), breathing 14.5 (σ ≈ 0.5). */
const baselines = (nights = 30): RecoveryBaselines => ({
  hrv: foldHistory(
    repeat(nights, () => Math.log(50)),
    SIGNALS.hrvLn,
  ),
  restingHr: foldHistory(
    repeat(nights, () => 55),
    SIGNALS.restingHr,
  ),
  breathing: foldHistory(
    repeat(nights, () => 14.5),
    SIGNALS.breathing,
  ),
})

const atBaseline: RecoveryNight = {
  hrvMs: 50,
  restingHr: 55,
  breathing: 14.5,
  sleepPerformance: 85,
  skinTemp: { dev: 0, sigma: 0.2 },
}

const scored = (night: RecoveryNight, b = baselines()) => {
  const r = recovery(night, b)
  if (r.status !== 'scored') throw new Error('expected a score')
  return r
}

describe('recovery', () => {
  it('calibrates until there is HRV tonight and 7 accepted nights', () => {
    expect(recovery(atBaseline, baselines(6))).toEqual({
      status: 'calibrating',
      nights: 6,
      needed: 7,
      reason: 'too-few-nights',
    })
    expect(recovery({ ...atBaseline, hrvMs: null }, baselines())).toMatchObject({
      status: 'calibrating',
      reason: 'no-hrv-tonight',
    })
    expect(recovery(atBaseline, baselines(7)).status).toBe('scored')
    const stale = {
      ...baselines(),
      hrv: foldHistory(
        [...repeat(20, () => Math.log(50)), ...repeat(15, () => null)],
        SIGNALS.hrvLn,
      ),
    }
    expect(recovery(atBaseline, stale)).toMatchObject({
      status: 'calibrating',
      reason: 'stale-baseline',
    })
  })

  it('scores ~58 with everything at baseline, building until 14 nights then solid', () => {
    const r = scored(atBaseline)
    expect(r.score).toBeCloseTo(57.9, 1)
    expect(r.band).toBe('yellow')
    expect(r.confidence).toBe('solid')
    expect(scored(atBaseline, baselines(10)).confidence).toBe('building')
  })

  it('bands at red < 34, yellow < 67, green ≥ 67', () => {
    expect(recoveryBand(33.9)).toBe('red')
    expect(recoveryBand(34)).toBe('yellow')
    expect(recoveryBand(66.9)).toBe('yellow')
    expect(recoveryBand(67)).toBe('green')
    expect(scored({ ...atBaseline, hrvMs: 50 * Math.exp(0.25) }).band).toBe('green')
    expect(scored({ ...atBaseline, hrvMs: 50 * Math.exp(-0.25) }).band).toBe('red')
  })

  it('reads HRV on ln(ms): the same ratio up and down moves the z by the same amount', () => {
    const b = baselines()
    const up = recoveryTerms({ ...atBaseline, hrvMs: 60 }, b).find((t) => t.key === 'hrv')!
    const down = recoveryTerms({ ...atBaseline, hrvMs: 50 / 1.2 }, b).find((t) => t.key === 'hrv')!
    expect(up.z).toBeCloseTo(-down.z, 6)
    expect(up.usual).toBeCloseTo(50, 6)
  })

  it('renormalises over the terms present', () => {
    const b = baselines()
    const hrvOnly: RecoveryNight = {
      hrvMs: 40,
      restingHr: null,
      breathing: null,
      sleepPerformance: null,
      skinTemp: null,
    }
    const terms = recoveryTerms(hrvOnly, b)
    expect(terms.map((t) => t.key)).toEqual(['hrv'])
    expect(scored(hrvOnly).score).toBeCloseTo(logisticScore(terms[0]!.z), 9)

    // HRV and sleep: weights 0.55 and 0.15 → 0.786 and 0.214.
    const withSleep = recoveryTerms({ ...hrvOnly, sleepPerformance: 61 }, b)
    const zSleep = (0.61 - 0.85) / 0.12
    expect(compositeZ(withSleep)).toBeCloseTo((0.55 * terms[0]!.z + 0.15 * zSleep) / 0.7, 9)

    // An unusable RHR baseline drops the term rather than scoring it.
    const young = { ...b, restingHr: foldHistory([55, 55], SIGNALS.restingHr) }
    expect(recoveryTerms(atBaseline, young).map((t) => t.key)).not.toContain('restingHr')
  })

  it('only penalises breathing above the usual and skin warming beyond 1σ', () => {
    const b = baselines()
    const breath = (v: number) =>
      recoveryTerms({ ...atBaseline, breathing: v }, b).find((t) => t.key === 'breathing')!.z
    expect(breath(13)).toBe(0)
    expect(breath(16)).toBeLessThan(-2)
    const skin = (dev: number) =>
      recoveryTerms({ ...atBaseline, skinTemp: { dev, sigma: 0.2 } }, b).find(
        (t) => t.key === 'skinTemp',
      )!.z
    expect(skin(-0.5)).toBe(-0)
    expect(skin(0.15)).toBe(-0)
    expect(skin(0.4)).toBeCloseTo(-1, 9)
  })

  it('explains the score with drivers that sum to the gap from baseline, give or take the interaction', () => {
    const r = scored({ ...atBaseline, hrvMs: 44, restingHr: 57, sleepPerformance: 78 })
    const keys = r.drivers.map((d) => d.key)
    expect(keys[0]).toBe('hrv') // biggest mover first
    const hrv = r.drivers[0]!
    expect(hrv.label).toBe('HRV below your usual')
    expect(hrv.points).toBeLessThan(0)
    expect(hrv.text).toMatch(/^HRV below your usual: −\d+$/)
    expect(r.drivers.find((d) => d.key === 'restingHr')!.label).toBe('Resting HR above your usual')
    expect(r.drivers.find((d) => d.key === 'sleep')!.label).toBe('Sleep performance 78%')
    expect(r.drivers.every((d) => d.points <= 0)).toBe(true)

    const sum = r.drivers.reduce((a, d) => a + d.points, 0)
    expect(sum + r.interaction).toBeCloseTo(r.score - r.baselineScore, 9)
    expect(Math.abs(r.interaction)).toBeLessThan(4)
    // Near baseline the rows are almost additive.
    const near = scored({ ...atBaseline, hrvMs: 48.5, restingHr: 55.5 })
    expect(Math.abs(near.interaction)).toBeLessThan(1)
  })

  it('reports a driver at baseline as 0 points', () => {
    const d = recoveryDrivers(recoveryTerms(atBaseline, baselines()))
    expect(d.every((x) => x.points === 0)).toBe(true)
    expect(d.find((x) => x.key === 'hrv')!.label).toBe('HRV at your usual')
    expect(d.find((x) => x.key === 'skinTemp')!.label).toBe('Skin temperature near your usual')
  })

  it('keeps Pulse’s weights', () => {
    expect(RECOVERY.weights).toEqual({
      hrv: 0.55,
      restingHr: 0.2,
      sleep: 0.15,
      breathing: 0.05,
      skinTemp: 0.05,
    })
  })
})
