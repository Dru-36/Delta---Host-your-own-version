// Derived from Pulse's src/core/algorithms/strainTarget.ts; see NOTICE.
// Today's strain range on 0–21: the 28-day mean strain scaled by today's Recovery band, clamped.
// Changes from Pulse: the ACWR is computed on linear zone TRIMP and uncoupled (last 7 days against
// the 21 before), per the evidence review's finding 1, since Pulse's ran on log-scaled Effort and
// could hardly fire. Only Pulse's cap (ACWR > 1.3 → upper bound at the base) is kept; the "lift"
// below 0.8 is dropped, because a taper is not a readiness problem (review). While Recovery is
// calibrating, the yellow band's range is used.
import { STRAIN_TARGET } from './config'
import { mean } from './days'
import type { RecoveryBand } from './recovery'

export interface StrainTarget {
  /** 0–21. */
  low: number
  high: number
  /** Mean daily strain over the window, 0–21; null on a cold start. */
  base: number | null
  band: RecoveryBand
  /** False when Recovery was calibrating and the yellow band stood in. */
  recoveryKnown: boolean
  coldStart: boolean
  /** Uncoupled ACWR on linear load, or null without enough days. */
  acwr: number | null
  capped: boolean
}

/**
 * Uncoupled acute:chronic ratio on linear load: mean of the last 7 days over the mean of the 21 before
 * them. `priorTrimp` is the days before today, oldest first; null is a day without data.
 */
export function acwr(priorTrimp: readonly (number | null)[]): number | null {
  const c = STRAIN_TARGET.acwr
  const window = priorTrimp.slice(-(c.acuteDays + c.chronicDays))
  const acute = window.slice(-c.acuteDays).filter((v): v is number => v != null)
  const chronic = window.slice(0, -c.acuteDays).filter((v): v is number => v != null)
  if (acute.length < c.minAcuteDays || chronic.length < c.minChronicDays) return null
  const a = mean(acute)!
  const ch = mean(chronic)!
  return ch > 0 ? a / ch : null
}

/**
 * @param priorStrain daily strain (0–21) for the days before today, oldest first; null is no data.
 * @param band today's Recovery band, or null while calibrating.
 * @param priorTrimp the same days' linear load, for the ACWR cap.
 */
export function strainTarget(
  priorStrain: readonly (number | null)[],
  band: RecoveryBand | null,
  priorTrimp: readonly (number | null)[] = [],
): StrainTarget {
  const c = STRAIN_TARGET
  const b: RecoveryBand = band ?? 'yellow'
  const recoveryKnown = band != null
  const days = priorStrain.slice(-c.windowDays).filter((v): v is number => v != null)
  const ratio = acwr(priorTrimp)
  if (days.length < c.minDays) {
    const [low, high] = c.coldStart[b]
    return {
      low,
      high,
      base: null,
      band: b,
      recoveryKnown,
      coldStart: true,
      acwr: ratio,
      capped: false,
    }
  }
  const base = mean(days)!
  const [kLow, kHigh] = c.multipliers[b]
  let low = kLow * base
  let high = kHigh * base
  const capped = ratio != null && ratio > c.acwr.capAbove
  if (capped) high = Math.min(high, base)
  low = Math.min(c.max, Math.max(c.min, low))
  high = Math.min(c.max, Math.max(c.min, high))
  // Widen downwards, so a cap on the upper bound holds (Pulse).
  if (high - low < c.minWidth) {
    low = Math.max(c.min, high - c.minWidth)
    high = low + c.minWidth
  }
  return { low, high, base, band: b, recoveryKnown, coldStart: false, acwr: ratio, capped }
}
