import { PLATES } from '../config'

export interface Gym {
  barKg: number
  /** Heaviest first. */
  platesKg: number[]
}

type GymSettings = { bar_kg?: number | null; plates_kg?: unknown }

const inRange = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi

/**
 * Your gym from the profile, each setting falling back to the default when unset or out of
 * range: a synced row from an older or odd client can't break plate maths.
 */
export function gymOf(profile: GymSettings | null | undefined): Gym {
  const plates = Array.isArray(profile?.plates_kg) ? [...new Set(profile.plates_kg.filter((p) => inRange(p, 0.1, 50)))].sort((a, b) => b - a) : []
  return {
    barKg: inRange(profile?.bar_kg, 0, 50) ? profile.bar_kg : PLATES.barKg,
    platesKg: plates.length ? plates : [...PLATES.platesKg],
  }
}
