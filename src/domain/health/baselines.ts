// Derived from Pulse's src/core/scoring/baselines.ts (a port of noop's Baselines.kt); see NOTICE.
// Winsorized EWMA personal baselines, one estimator for every signal, with the fixes from Pulse's
// evidence review: HRV on ln(ms) with a 0.08 floor, re-seeding after a level shift, and σ floors for
// whole-bpm resting HR and smooth breathing rate. A baseline is always folded from the nights BEFORE
// the scored one.
import { BASELINE, RECOVERY, SIGMA_PER_SPREAD, SIGNALS, type SignalCfg } from './config'
import { byDate, historyLength, priorDays } from './days'
import type { HealthDayInput } from './types'

export type BaselineStatus = 'calibrating' | 'provisional' | 'trusted' | 'stale'

export interface BaselineState {
  /** Robust EWMA centre. */
  baseline: number
  /** EWMA of absolute deviations, floored. σ = 1.253 × spread. */
  spread: number
  /** Accepted nights. */
  nValid: number
  nightsSinceUpdate: number
  status: BaselineStatus
  /** Values of the current run of hard-outlier rejections, all on one side of the centre. */
  rejectRun: number[]
  /** Times this baseline re-seeded after a level shift. */
  reseeds: number
}

/** Half-life in nights → EWMA smoothing factor. */
export const lambda = (halfLife: number): number => 1 - 0.5 ** (1 / halfLife)

export function computeStatus(nValid: number, nightsSinceUpdate: number): BaselineStatus {
  if (nightsSinceUpdate > BASELINE.staleDays && nValid >= BASELINE.minNightsSeed) return 'stale'
  if (nValid < BASELINE.minNightsSeed) return 'calibrating'
  if (nValid < BASELINE.minNightsTrust) return 'provisional'
  return 'trusted'
}

export const isUsable = (s: BaselineState | null): s is BaselineState =>
  s != null && (s.status === 'provisional' || s.status === 'trusted')

const make = (
  baseline: number,
  spread: number,
  nValid: number,
  nightsSinceUpdate: number,
  rejectRun: number[],
  reseeds: number,
): BaselineState => ({
  baseline,
  spread,
  nValid,
  nightsSinceUpdate,
  status: computeStatus(nValid, nightsSinceUpdate),
  rejectRun,
  reseeds,
})

const inRange = (v: number | null, cfg: SignalCfg): v is number =>
  v != null && Number.isFinite(v) && cfg.minVal <= v && v <= cfg.maxVal

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2
}

/**
 * Fold one night. A null or implausible value holds the state. Once settled, a hard outlier is not
 * folded; after `reseedAfter` consecutive outliers on the same side the baseline re-seeds at their
 * median, keeping its spread (review finding 3: Pulse's baseline froze for good after a level shift).
 */
export function update(
  prev: BaselineState | null,
  value: number | null,
  cfg: SignalCfg,
): BaselineState {
  if (prev == null) {
    if (inRange(value, cfg)) return make(value, cfg.floorSpread, 1, 0, [], 0)
    return make((cfg.minVal + cfg.maxVal) / 2, cfg.floorSpread, 0, 1, [], 0)
  }
  if (!inRange(value, cfg)) {
    return make(
      prev.baseline,
      prev.spread,
      prev.nValid,
      prev.nightsSinceUpdate + 1,
      prev.rejectRun,
      prev.reseeds,
    )
  }
  if (prev.nValid === 0) return make(value, cfg.floorSpread, 1, 0, [], prev.reseeds)

  const young = prev.nValid < BASELINE.earlyAdaptNights
  if (!young && Math.abs(value - prev.baseline) > BASELINE.hardOutlierK * prev.spread) {
    const side = Math.sign(value - prev.baseline)
    const sameSide =
      prev.rejectRun.length > 0 && Math.sign(prev.rejectRun[0]! - prev.baseline) === side
    const run = sameSide ? [...prev.rejectRun, value] : [value]
    if (run.length >= BASELINE.reseedAfter) {
      return make(median(run), prev.spread, prev.nValid + run.length, 0, [], prev.reseeds + 1)
    }
    // Seen but not folded: the night counts as an update, so the baseline does not go stale.
    return make(prev.baseline, prev.spread, prev.nValid, 0, run, prev.reseeds)
  }

  const effSpread = young ? prev.spread * BASELINE.earlySpreadInflate : prev.spread
  const lb = lambda(young ? BASELINE.earlyHalfLifeB : cfg.halfLifeB)
  const ls = lambda(cfg.halfLifeS)
  const clamped = Math.max(
    prev.baseline - BASELINE.winsorK * effSpread,
    Math.min(prev.baseline + BASELINE.winsorK * effSpread, value),
  )
  const baseline = lb * clamped + (1 - lb) * prev.baseline
  // The spread tracks the unclamped value (Pulse).
  const spread = Math.max(cfg.floorSpread, ls * Math.abs(value - baseline) + (1 - ls) * prev.spread)
  return make(baseline, spread, prev.nValid + 1, 0, [], prev.reseeds)
}

/** Replay nightly values oldest first; null is a missing night. */
export function foldHistory(values: readonly (number | null)[], cfg: SignalCfg): BaselineState {
  let s: BaselineState | null = null
  for (const v of values) s = update(s, v, cfg)
  return s ?? make((cfg.minVal + cfg.maxVal) / 2, cfg.floorSpread, 0, 0, [], 0)
}

/** Gaussian σ from the abs-dev spread. */
export const sigma = (s: BaselineState): number => Math.max(SIGMA_PER_SPREAD * s.spread, 1e-9)

/** (value − centre) / σ. */
export const zScore = (value: number, s: BaselineState): number => (value - s.baseline) / sigma(s)

// ── Signals ──────────────────────────────────────────────────────────────────

export type SignalKey = 'hrv' | 'restingHr' | 'breathing' | 'spo2' | 'skinTemp'

const positive = (v: number | null): number | null => (v != null && v > 0 ? v : null)

/** Each signal's nightly value on the baseline's own scale (HRV as ln ms), and its config. */
export const SIGNAL_PICKS: Record<SignalKey, [(d: HealthDayInput) => number | null, SignalCfg]> = {
  hrv: [(d) => (positive(d.hrv_ms) == null ? null : Math.log(d.hrv_ms!)), SIGNALS.hrvLn],
  restingHr: [(d) => d.resting_hr, SIGNALS.restingHr],
  breathing: [(d) => d.breathing_rate, SIGNALS.breathing],
  spo2: [(d) => d.spo2_pct, SIGNALS.spo2],
  skinTemp: [(d) => d.skin_temp_c, SIGNALS.skinTemp],
}

/** Tonight's value of a signal on its baseline scale. */
export const signalValue = (
  day: HealthDayInput | null | undefined,
  key: SignalKey,
): number | null => {
  if (!day) return null
  const v = SIGNAL_PICKS[key][0](day)
  return v != null && Number.isFinite(v) ? v : null
}

/** A signal's baseline as of the morning of `date`, from the nights before it. */
export function signalBaseline(
  map: Map<string, HealthDayInput>,
  date: string,
  key: SignalKey,
): BaselineState {
  const [pick, cfg] = SIGNAL_PICKS[key]
  const n = historyLength(map, date, BASELINE.historyDays)
  return foldHistory(
    priorDays(map, date, n).map((d) => (d ? pick(d) : null)),
    cfg,
  )
}

export function allBaselines(
  days: readonly HealthDayInput[] | Map<string, HealthDayInput>,
  date: string,
): Record<SignalKey, BaselineState> {
  const map = days instanceof Map ? days : byDate(days)
  return {
    hrv: signalBaseline(map, date, 'hrv'),
    restingHr: signalBaseline(map, date, 'restingHr'),
    breathing: signalBaseline(map, date, 'breathing'),
    spo2: signalBaseline(map, date, 'spo2'),
    skinTemp: signalBaseline(map, date, 'skinTemp'),
  }
}

// ── Skin temperature ─────────────────────────────────────────────────────────

export interface SkinTempDeviation {
  /** °C above (+) or below (−) the usual. */
  dev: number
  /** σ of the nightly deviation, °C. */
  sigma: number
  /** google: Google's baseline and 30-night SD; baseline: our own EWMA of the absolute temperature. */
  source: 'google' | 'baseline'
}

/**
 * Tonight's skin-temperature deviation. Google's own baseline and its relativeNightlyStddev30dCelsius
 * as σ when it sends them (review finding 4), otherwise our baseline of the absolute temperature.
 */
export function skinTempDeviation(
  tonight: HealthDayInput | null | undefined,
  own: BaselineState | null,
): SkinTempDeviation | null {
  const t = tonight?.skin_temp_c
  if (t == null || !Number.isFinite(t)) return null
  const gBase = tonight?.skin_temp_baseline_c
  if (gBase != null && Number.isFinite(gBase)) {
    const sd = tonight?.skin_temp_sd_c
    if (sd != null && Number.isFinite(sd)) {
      return { dev: t - gBase, sigma: Math.max(sd, RECOVERY.skinTempSdFloorC), source: 'google' }
    }
    // Google's baseline without its SD: our σ, around Google's centre.
    if (isUsable(own)) return { dev: t - gBase, sigma: sigma(own), source: 'google' }
    return null
  }
  if (!isUsable(own)) return null
  return { dev: t - own.baseline, sigma: sigma(own), source: 'baseline' }
}
