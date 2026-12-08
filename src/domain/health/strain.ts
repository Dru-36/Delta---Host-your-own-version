// Derived from Pulse's src/core/scoring/strain.ts (noop's StrainScorer); see NOTICE.
//
// Daily strain 0–21 from Google's daily minutes in its four %HRR zones, since Protocol never fetches
// the minute heart-rate stream that Pulse's strain reads.
//
// Mapping. Pulse's default strain is an Edwards-style TRIMP on heart-rate reserve: each minute weighs
// 0 below 50 % HRR, then 1–5 from 50/60/70/80/90 %, and strain = 21 · ln(TRIMP + 1) / ln(7201). Google's
// zones are light < 40 %, moderate 40–59 %, vigorous 60–84 % and peak ≥ 85 % HRR, so each zone gets the
// mean Edwards weight of a minute spread evenly through it (STRAIN.zoneWeights: 0, 0.5, 2.8, 4.67), and
// zone TRIMP = Σ weight × minutes goes through Pulse's own log map unchanged.
//
// Assumptions and limits:
// - Minutes are spread evenly within a zone. A steady effort near a zone edge is off by up to one
//   Edwards step: a whole hour at 45 % HRR scores 30 here and 0 in Pulse; at 55 % it is 30 against 60.
//   Mixed sessions, which sweep through a band, land close (see strain.test.ts).
// - Google's zones use its own resting HR and HRmax (220 − age); Pulse uses Tanaka and the night's
//   resting HR. Zone edges can differ by a few bpm.
// - Light minutes (< 40 % HRR) weigh nothing, as in Pulse, so all-day pottering adds no strain.
// - A logged lifting session counts only through the heart-rate minutes the watch saw.
import { STRAIN } from './config'
import type { HealthDayInput } from './types'

export interface ZoneMinutes {
  light: number
  moderate: number
  vigorous: number
  peak: number
}

/** The day's zone minutes, or null when Google sent none (missing zones within a day count as 0). */
export function zoneMinutes(day: HealthDayInput | null | undefined): ZoneMinutes | null {
  if (!day) return null
  const raw = [day.zone_light_min, day.zone_moderate_min, day.zone_vigorous_min, day.zone_peak_min]
  if (raw.every((v) => v == null || !Number.isFinite(v))) return null
  const v = (x: number | null) => (x != null && Number.isFinite(x) && x > 0 ? x : 0)
  return {
    light: v(day.zone_light_min),
    moderate: v(day.zone_moderate_min),
    vigorous: v(day.zone_vigorous_min),
    peak: v(day.zone_peak_min),
  }
}

/** Linear load: Σ zone weight × minutes, in Pulse's Edwards TRIMP units. */
export function zoneTrimp(z: ZoneMinutes): number {
  const w = STRAIN.zoneWeights
  return w.light * z.light + w.moderate * z.moderate + w.vigorous * z.vigorous + w.peak * z.peak
}

/** Pulse's log map onto 0–21: 21 · ln(TRIMP + 1) / ln(7201), clamped. */
export function trimpToStrain(trimp: number): number {
  if (!(trimp > 0)) return 0
  const s = (STRAIN.scaleMax * Math.log(trimp + 1)) / Math.log(STRAIN.denominator)
  return Math.min(STRAIN.scaleMax, Math.round(s * 100) / 100)
}

export interface DayStrain {
  /** 0–21. */
  strain: number
  /** Linear load behind it, for averages and ratios. */
  trimp: number
  zones: ZoneMinutes
}

export function dayStrain(day: HealthDayInput | null | undefined): DayStrain | null {
  const zones = zoneMinutes(day)
  if (!zones) return null
  const trimp = zoneTrimp(zones)
  return { strain: trimpToStrain(trimp), trimp, zones }
}

// ── Pulse's minute-level reference, for validating the mapping in tests ─────────────────────────────

/** Pulse's Edwards weight 0–5 for a %HRR (0–100+). */
export function edwardsWeight(pctHrr: number): number {
  if (pctHrr >= 90) return 5
  if (pctHrr >= 80) return 4
  if (pctHrr >= 70) return 3
  if (pctHrr >= 60) return 2
  if (pctHrr >= 50) return 1
  return 0
}

/** Google's zone for a %HRR. */
export function googleZone(pctHrr: number): keyof ZoneMinutes {
  if (pctHrr >= 85) return 'peak'
  if (pctHrr >= 60) return 'vigorous'
  if (pctHrr >= 40) return 'moderate'
  return 'light'
}

const pctHrr = (bpm: number, restingHr: number, maxHr: number) =>
  ((bpm - restingHr) / Math.max(1, maxHr - restingHr)) * 100

/** Pulse's strain (0–21) from one heart-rate reading per minute. */
export function pulseMinuteStrain(
  bpmPerMinute: readonly number[],
  restingHr: number,
  maxHr: number,
): number {
  let trimp = 0
  for (const bpm of bpmPerMinute) trimp += edwardsWeight(pctHrr(bpm, restingHr, maxHr))
  return trimpToStrain(trimp)
}

/** The same minutes binned into Google's zones, as the API would report them. */
export function binIntoGoogleZones(
  bpmPerMinute: readonly number[],
  restingHr: number,
  maxHr: number,
): ZoneMinutes {
  const z: ZoneMinutes = { light: 0, moderate: 0, vigorous: 0, peak: 0 }
  for (const bpm of bpmPerMinute) z[googleZone(pctHrr(bpm, restingHr, maxHr))]++
  return z
}
