// Derived in part from Pulse and noop (PolyForm Noncommercial 1.0.0); see NOTICE at the repo root.
// Every tunable constant of the health scoring lives here. "Pulse" marks a value taken unchanged from
// Pulse; "review" marks one changed by Pulse's own evidence reviews (docs/research/*.md); "ours" is new.

/** Shape of one signal's baseline: plausible range, minimum spread and half-lives (nights). */
export interface SignalCfg {
  /** Values below are skipped as implausible. */
  minVal: number
  /** Values above are skipped as implausible. */
  maxVal: number
  /** Floor on the abs-dev spread. σ = 1.253 × spread, so σ ≥ 1.253 × floorSpread. */
  floorSpread: number
  /** Half-life of the centre, nights. */
  halfLifeB: number
  /** Half-life of the spread, nights. */
  halfLifeS: number
}

const signal = (minVal: number, maxVal: number, floorSpread: number): SignalCfg => ({
  minVal,
  maxVal,
  floorSpread,
  halfLifeB: 14,
  halfLifeS: 21,
})

/** Winsorized-EWMA baselines (Pulse's baselines.ts, from noop's Baselines.kt). */
export const BASELINE = {
  /** Winsorize each value to centre ± winsorK × spread (Pulse). */
  winsorK: 3,
  /** Once settled, a value more than this many spreads away is rejected (Pulse). */
  hardOutlierK: 5,
  /** Accepted nights before a baseline is usable (Pulse). */
  minNightsSeed: 4,
  /** Accepted nights before a baseline is trusted (Pulse). */
  minNightsTrust: 14,
  /** Nights without an update before a baseline goes stale (Pulse). */
  staleDays: 14,
  /** Below this many accepted nights the centre adapts fast and the outlier gate is off (Pulse). */
  earlyAdaptNights: 8,
  earlyHalfLifeB: 3,
  earlySpreadInflate: 2.5,
  /** Consecutive same-side rejections that re-seed the baseline at the new level (review finding 3). */
  reseedAfter: 3,
  /** Calendar days of history folded into a baseline (ours; older nights weigh < 0.1 %). */
  historyDays: 365,
} as const

/** Gaussian σ from the mean absolute deviation: √(π/2). */
export const SIGMA_PER_SPREAD = 1.253

/** One estimator, one set of floors for every signal (review finding 4). */
export const SIGNALS = {
  /** ln(HRV ms), 8–250 ms. Floor 0.08 → σ ≥ 0.10 ≈ 10 % (review finding 2; Pulse's readiness_hrv_ln). */
  hrvLn: signal(Math.log(8), Math.log(250), 0.08),
  /** Whole-bpm resting HR. Floor σ ≈ 2.0 bpm (review: 1.5–2 bpm σ; Pulse used spread 2.0 = σ 2.5). */
  restingHr: signal(30, 120, 1.6),
  /** Breaths/min, a smooth nightly average. Floor σ ≈ 0.5 (review: 0.4–0.5 σ). */
  breathing: signal(4, 40, 0.4),
  /** Absolute nightly skin temperature, °C, when Google gives no baseline (Pulse). */
  skinTemp: signal(20, 42, 0.3),
  /** Nightly SpO2, % (Pulse's health monitor). */
  spo2: signal(70, 100, 0.5),
} as const

export const RECOVERY = {
  /** Term weights; missing terms drop and the rest renormalise (Pulse). */
  weights: { hrv: 0.55, restingHr: 0.2, sleep: 0.15, breathing: 0.05, skinTemp: 0.05 },
  /** Recovery = 100 / (1 + e^(−k (Z − z0))); Z = 0 maps to ~58 (Pulse). */
  logisticK: 1.6,
  logisticZ0: -0.2,
  /** Red below 34, yellow below 67, green from 67 (Pulse). */
  redBelow: 34,
  yellowBelow: 67,
  /** Sleep term z = (performance − centre) / scale, performance on 0–1 (Pulse). */
  sleepPerfCenter: 0.85,
  sleepPerfScale: 0.12,
  /** Accepted prior HRV nights before Recovery is scored (Pulse; matches Google's 7 nights). */
  minNights: 7,
  /** Skin temperature only costs points above this many σ of warming (review). */
  skinTempFreeZ: 1,
  /** Floor on Google's 30-night skin-temperature SD, °C (ours: a 0 SD would flag every night). */
  skinTempSdFloorC: 0.1,
} as const

export const SLEEP = {
  /** Performance weights; restorative drops on unstaged nights and consistency without SRI (Pulse + review). */
  weights: { duration: 0.5, efficiency: 0.2, restorative: 0.2, consistency: 0.1 },
  /** Fewer prior nights than this → the age floor as the need (Pulse: 8 h). */
  minNeedNights: 7,
  /** Nights behind the personal need (Pulse passes 28). */
  needWindowNights: 28,
  maxNeedHours: 9.5,
  /** Need floor by age: 9 h under 18, 7.5 h from 65 (review finding 5), else 8 h. */
  needFloor: { under18: 9, adult: 8, from65: 7.5 },
  restorativeTargetShare: 0.5,
  deepShareTarget: 0.13,
  deepFloorFactor: 0.5,
  /** Debt = max(0, carry × debt + need − slept) (review finding 3; Pulse used 0.55 × max(0, …)). */
  debtCarry: 0.8,
  /** Debt below this clears (Pulse). */
  debtClearMin: 10,
  debtWindowNights: 14,
} as const

export const SRI = {
  /** Noon-to-noon days in the window (Pulse). */
  windowDays: 7,
  /** Days with a sleep session needed for an SRI (ours; Pulse needs one pair). */
  minCoveredDays: 5,
} as const

export const PLANNER = {
  /** Hours of extra need per strain point above the 28-day mean (Pulse). */
  hoursPerStrainPoint: 0.05,
  /** Share of current debt to repay tonight (Pulse). */
  debtRepayShare: 0.2,
  /** Cap on tonight's repayment, minutes (review: keep repayment achievable). */
  maxDebtRepayMin: 60,
  /** Nights behind typical wake time and efficiency (Pulse). */
  windowNights: 14,
  defaultEfficiency: 0.9,
  shares: [1, 0.85, 0.7],
} as const

export const STRAIN = {
  /**
   * Mean Edwards weight of a minute in each of Google's %HRR zones, assuming minutes spread evenly
   * through the band. Edwards weights 1–5 start at 50/60/70/80/90 % HRR (Pulse's strain.ts).
   * light  (< 40 %):   0
   * moderate (40–59 %): 40–50 → 0, 50–60 → 1                      = 0.5
   * vigorous (60–84 %): 60–70 → 2, 70–80 → 3, 80–85 → 4            = (20 + 30 + 20) / 25 = 2.8
   * peak   (≥ 85 %):   85–90 → 4, 90–100 → 5                       = (20 + 50) / 15 ≈ 4.67
   */
  zoneWeights: { light: 0, moderate: 0.5, vigorous: 2.8, peak: 70 / 15 },
  /** Pulse's log-map denominator: 24 h in Edwards zone 5 (7200) + 1 → strain 21. */
  denominator: 7201,
  scaleMax: 21,
} as const

export const STRAIN_TARGET = {
  windowDays: 28,
  /** Fewer days with strain → the cold-start range (Pulse). */
  minDays: 14,
  multipliers: { green: [1.0, 1.25], yellow: [0.8, 1.0], red: [0.5, 0.75] },
  coldStart: { green: [14, 18], yellow: [10, 14], red: [6, 10] },
  min: 4,
  max: 19,
  minWidth: 2,
  /**
   * Uncoupled ACWR on linear zone TRIMP: the last 7 days against the 21 before (review finding 1).
   * Only Pulse's cap is kept; its "lift" below 0.8 is dropped (a taper is not a problem, per the review).
   */
  acwr: { acuteDays: 7, chronicDays: 21, minAcuteDays: 4, minChronicDays: 14, capAbove: 1.3 },
} as const

export const HEALTH_MONITOR = {
  /** Range half-width, σ (Pulse). */
  rangeSigmas: 2,
  /** SpO2 below this is low whatever the personal range (Pulse). */
  spo2FloorPct: 95,
} as const

export const FITNESS = {
  /** Lowest percentile of each category; below fair is poor (Pulse). */
  categoryFloors: { fair: 20, good: 40, excellent: 60, superior: 80 },
  /** Healthspan's VO2 max reference percentile (Pulse). */
  referencePercentile: 75,
  /** Use the newest VO2 max within this many days (ours: Fitbit can go months without one). */
  lookbackDays: 365,
  /** A VO2 max older than this is shown as stale (ours). */
  staleAfterDays: 90,
} as const

export const HEALTHSPAN = {
  /** Shrink on Σ ln HR for correlated inputs (Pulse, from noop). */
  overlapShrink: 0.75,
  /** Gompertz doubling time, years (Pulse). */
  doublingYears: 8,
  clampYears: 15,
  paceScaleYears: 5,
  paceMin: -1,
  paceMax: 3,
  /**
   * Weight on VO2 max. Pulse uses 1 for run VO2 max and 0.5 for the daily estimate (which leans on
   * resting HR, already a term). Protocol stores one VO2 max of unknown origin, so it takes 0.5.
   */
  vo2maxWeight: 0.5,
  ageWindowDays: 180,
  paceWindowDays: 30,
  minDays: 20,
  minTerms: 5,
  /** SRI is sampled every this many days inside the window (ours, for speed). */
  sriEveryDays: 7,
  stepsPlateau: { under60: 10_000, from60: 8_000 },
  reference: {
    restingHr: 60,
    sleepHours: 7.5,
    sri: 86.3,
    zone13: 150,
    zone45: 75,
    strength: 40,
    leanMass: { male: 18.9, female: 15.4 },
  },
} as const
