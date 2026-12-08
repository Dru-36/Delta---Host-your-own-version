import { PLATES } from '../config'

export interface PlateLoad {
  /** Plates for one side of the bar, heaviest first. */
  perSide: number[]
  /** Kilograms the plates couldn't make up (0 when the weight loads exactly). */
  leftover: number
}

const round = (n: number) => Math.round(n * 1000) / 1000

/**
 * The plates to put on each side of the bar for a total weight, greedily from the heaviest.
 * Null when the weight is less than the bar.
 */
export function platesPerSide(
  totalKg: number,
  barKg: number = PLATES.barKg,
  plates: readonly number[] = PLATES.platesKg,
): PlateLoad | null {
  if (!(totalKg >= barKg)) return null
  let side = round((totalKg - barKg) / 2)
  const perSide: number[] = []
  for (const p of [...plates].sort((a, b) => b - a)) {
    while (side >= p - 1e-9) {
      perSide.push(p)
      side = round(side - p)
    }
  }
  return { perSide, leftover: round(side * 2) }
}
