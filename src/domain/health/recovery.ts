// Derived from Pulse's src/core/scoring/recovery.ts and drivers.ts (from noop); see NOTICE.
//
// Recovery 0–100: per-signal z-scores against personal baselines, a weighted mean renormalised over
// the terms present, and a logistic map. Changes from Pulse, all from its evidence review:
// - HRV is z-scored on ln(ms) (finding 2).
// - Resting HR is Google's daily value (no minute HR stream; Pulse used the night's lowest 5-min mean).
// - Breathing only costs points when above the usual; below-usual earns nothing (review table).
// - Skin temperature is a z against Google's 30-night SD, and only warming beyond 1σ costs points
//   (review table: the symmetric raw-°C penalty docked the luteal phase and was otherwise inert).
// - The sleep term is Protocol's sleep performance (sleep.ts), on Pulse's fixed 0.85 / 0.12 scale.
// The dormant recovery-index and activity-balance terms are not ported.
import type { BaselineState } from './baselines'
import { isUsable, skinTempDeviation, zScore } from './baselines'
import { RECOVERY } from './config'
import { clamp, roundHalfAway } from './days'

export type RecoveryBand = 'red' | 'yellow' | 'green'

export function recoveryBand(score: number): RecoveryBand {
  if (score < RECOVERY.redBelow) return 'red'
  if (score < RECOVERY.yellowBelow) return 'yellow'
  return 'green'
}

export function logisticScore(compositeZ: number): number {
  return clamp(
    100 / (1 + Math.exp(-RECOVERY.logisticK * (compositeZ - RECOVERY.logisticZ0))),
    0,
    100,
  )
}

export type TermKey = 'hrv' | 'restingHr' | 'sleep' | 'breathing' | 'skinTemp'

export interface RecoveryTerm {
  key: TermKey
  /** Oriented so that higher is better. */
  z: number
  /** Configured weight, before renormalising. */
  weight: number
  /** Tonight, in display units (ms, bpm, %, breaths/min, °C deviation). */
  value: number
  /** The usual, in the same units; null for sleep (fixed centre) and skin temperature (already relative). */
  usual: number | null
}

export function compositeZ(terms: readonly RecoveryTerm[]): number | null {
  const total = terms.reduce((a, t) => a + t.weight, 0)
  if (total <= 0) return null
  return terms.reduce((a, t) => a + t.z * t.weight, 0) / total
}

export interface RecoveryNight {
  hrvMs: number | null
  restingHr: number | null
  breathing: number | null
  /** Sleep performance 0–100. */
  sleepPerformance: number | null
  skinTemp: { dev: number; sigma: number } | null
}

export interface RecoveryBaselines {
  hrv: BaselineState
  restingHr: BaselineState
  breathing: BaselineState
}

/** The present terms. HRV is required by the caller's gate; RHR and breathing need usable baselines. */
export function recoveryTerms(night: RecoveryNight, b: RecoveryBaselines): RecoveryTerm[] {
  const w = RECOVERY.weights
  const terms: RecoveryTerm[] = []
  if (night.hrvMs != null && night.hrvMs > 0) {
    terms.push({
      key: 'hrv',
      z: zScore(Math.log(night.hrvMs), b.hrv),
      weight: w.hrv,
      value: night.hrvMs,
      usual: Math.exp(b.hrv.baseline),
    })
  }
  if (night.restingHr != null && isUsable(b.restingHr)) {
    terms.push({
      key: 'restingHr',
      z: -zScore(night.restingHr, b.restingHr),
      weight: w.restingHr,
      value: night.restingHr,
      usual: b.restingHr.baseline,
    })
  }
  if (night.sleepPerformance != null) {
    terms.push({
      key: 'sleep',
      z: (night.sleepPerformance / 100 - RECOVERY.sleepPerfCenter) / RECOVERY.sleepPerfScale,
      weight: w.sleep,
      value: night.sleepPerformance,
      usual: null,
    })
  }
  if (night.breathing != null && isUsable(b.breathing)) {
    terms.push({
      key: 'breathing',
      z: Math.min(0, -zScore(night.breathing, b.breathing)),
      weight: w.breathing,
      value: night.breathing,
      usual: b.breathing.baseline,
    })
  }
  if (night.skinTemp != null) {
    const z = night.skinTemp.dev / night.skinTemp.sigma
    terms.push({
      key: 'skinTemp',
      z: -Math.max(0, z - RECOVERY.skinTempFreeZ),
      weight: w.skinTemp,
      value: night.skinTemp.dev,
      usual: null,
    })
  }
  return terms
}

export interface RecoveryDriver {
  key: TermKey
  /** e.g. "HRV below your usual". */
  label: string
  /** Score minus the score with this term at its usual (z = 0), whole points. */
  points: number
  /** e.g. "HRV below your usual: −11". */
  text: string
  value: number
  usual: number | null
}

const NAMES: Record<TermKey, string> = {
  hrv: 'HRV',
  restingHr: 'Resting HR',
  sleep: 'Sleep',
  breathing: 'Breathing rate',
  skinTemp: 'Skin temperature',
}

function driverLabel(t: RecoveryTerm): string {
  if (t.key === 'sleep') return `Sleep performance ${Math.round(t.value)}%`
  if (t.key === 'skinTemp') {
    return t.z < 0 ? 'Skin temperature warmer than usual' : 'Skin temperature near your usual'
  }
  const delta = t.usual == null ? 0 : t.value - t.usual
  // Within display rounding of the usual reads as "at".
  const tol = t.key === 'breathing' ? 0.05 : 0.5
  if (Math.abs(delta) < tol) return `${NAMES[t.key]} at your usual`
  return `${NAMES[t.key]} ${delta > 0 ? 'above' : 'below'} your usual`
}

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')

/**
 * One row per term: the score minus the score with that term held at baseline. Marginal effects, so
 * far from baseline they don't add up exactly; `interaction` in the result covers the remainder.
 */
export function recoveryDrivers(terms: readonly RecoveryTerm[]): RecoveryDriver[] {
  const full = compositeZ(terms)
  if (full == null) return []
  const score = logisticScore(full)
  return terms
    .map((t) => {
      const neutral = compositeZ(terms.map((u) => (u === t ? { ...u, z: 0 } : u)))!
      const points = roundHalfAway(score - logisticScore(neutral))
      const label = driverLabel(t)
      return {
        key: t.key,
        label,
        points,
        text: `${label}: ${signed(points)}`,
        value: t.value,
        usual: t.usual,
      }
    })
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points))
}

export type RecoveryResult =
  | {
      status: 'calibrating'
      /** Accepted prior HRV nights so far. */
      nights: number
      needed: number
      reason: 'no-hrv-tonight' | 'too-few-nights' | 'stale-baseline'
    }
  | {
      status: 'scored'
      /** 0–100. */
      score: number
      band: RecoveryBand
      /** building until the HRV baseline is trusted (14 nights), then solid. */
      confidence: 'building' | 'solid'
      compositeZ: number
      terms: RecoveryTerm[]
      drivers: RecoveryDriver[]
      /** The score with every term at baseline (~58). */
      baselineScore: number
      /** score − baselineScore − Σ driver points: what the one-at-a-time rows don't explain. */
      interaction: number
    }

/**
 * Recovery for one night, gated as in Pulse: tonight's HRV must exist and the HRV baseline must be
 * usable with at least 7 accepted nights; otherwise "calibrating".
 */
export function recovery(night: RecoveryNight, b: RecoveryBaselines): RecoveryResult {
  const needed = RECOVERY.minNights
  const nights = b.hrv.nValid
  if (night.hrvMs == null || !(night.hrvMs > 0))
    return { status: 'calibrating', nights, needed, reason: 'no-hrv-tonight' }
  if (nights < needed) return { status: 'calibrating', nights, needed, reason: 'too-few-nights' }
  if (!isUsable(b.hrv)) return { status: 'calibrating', nights, needed, reason: 'stale-baseline' }

  const terms = recoveryTerms(night, b)
  const z = compositeZ(terms)!
  const score = logisticScore(z)
  const drivers = recoveryDrivers(terms)
  const baselineScore = logisticScore(0)
  return {
    status: 'scored',
    score,
    band: recoveryBand(score),
    confidence: b.hrv.status === 'trusted' ? 'solid' : 'building',
    compositeZ: z,
    terms,
    drivers,
    baselineScore,
    interaction: score - baselineScore - drivers.reduce((a, d) => a + d.points, 0),
  }
}

/** Tonight's skin-temperature input for recovery(), from the row and our own skin baseline. */
export function recoverySkinTemp(
  tonight: Parameters<typeof skinTempDeviation>[0],
  own: BaselineState,
): RecoveryNight['skinTemp'] {
  const d = skinTempDeviation(tonight, own)
  return d ? { dev: d.dev, sigma: d.sigma } : null
}
