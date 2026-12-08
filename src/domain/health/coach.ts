// One short sentence for Today from the Recovery band and the strain target. Advice only.
import type { RecoveryResult } from './recovery'
import type { StrainTarget } from './strainTarget'

const range = (t: StrainTarget) => `${Math.round(t.low)}–${Math.round(t.high)}`

/**
 * @param strainSoFar today's strain (0–21), or null.
 */
export function coachLine(
  recovery: RecoveryResult | null,
  target: StrainTarget,
  strainSoFar: number | null,
): string {
  if (strainSoFar != null && strainSoFar >= target.high) {
    return `Target reached at ${strainSoFar.toFixed(1)} strain. Recover well tonight.`
  }
  if (recovery?.status === 'calibrating' && recovery.reason === 'stale-baseline') {
    return `Recovery is recalibrating after a gap. Aim for ${range(target)} strain.`
  }
  if (recovery?.status === 'calibrating' && recovery.nights >= recovery.needed) {
    return `No Recovery today (no HRV from last night). Aim for ${range(target)} strain.`
  }
  if (!recovery || recovery.status === 'calibrating') {
    const nights = recovery
      ? `${Math.min(recovery.nights, recovery.needed)} of ${recovery.needed} nights`
      : 'no nights yet'
    return `Recovery is calibrating (${nights}). Aim for ${range(target)} strain.`
  }
  switch (recovery.band) {
    case 'green':
      return `Recovered. Aim for ${range(target)} strain; go for the top set.`
    case 'yellow':
      return `Steady. Aim for ${range(target)} strain; train, but leave a rep in reserve.`
    case 'red':
      return `Low recovery. Keep it light: ${range(target)} strain.`
  }
}
