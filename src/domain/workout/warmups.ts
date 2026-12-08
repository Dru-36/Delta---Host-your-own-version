import { PLATES, WARMUP } from '../config'

export interface WarmupSet {
  weight_kg: number
  reps: number
}

/**
 * Warm-up sets building to a working weight, lightest first. Barbell lifts start with the empty
 * bar, then 40%, 60% and 80%; anything else ramps at 50% and 75%. Weights round down to `stepKg`,
 * and steps that would repeat a weight, or reach the working weight, are dropped.
 */
export function warmupSets(workingKg: number, equipment: string | null, stepKg: number, barKg: number = PLATES.barKg): WarmupSet[] {
  if (!(workingKg > 0)) return []
  const down = (kg: number) => Math.floor(kg / stepKg + 1e-9) * stepKg
  const barbell = equipment === 'barbell'
  const out: WarmupSet[] = []
  if (barbell) {
    if (workingKg <= barKg) return []
    out.push({ weight_kg: barKg, reps: WARMUP.barbell.barReps })
  }
  for (const [fraction, reps] of barbell ? WARMUP.barbell.steps : WARMUP.other.steps) {
    const kg = Math.round(down(workingKg * fraction) * 1000) / 1000
    const floor = out[out.length - 1]?.weight_kg ?? 0
    if (kg > floor && kg < workingKg) out.push({ weight_kg: kg, reps })
  }
  return out
}
