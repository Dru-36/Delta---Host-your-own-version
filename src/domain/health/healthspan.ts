// Derived from Pulse's src/core/algorithms/healthspan.ts and healthspanFactor.ts; see NOTICE.
// Pulse Age and Pace of Aging, an estimate. Each input maps to a log hazard ratio through a
// piecewise-linear dose-response curve from a cited cohort study; the terms are taken against a
// reference profile for the age, summed, shrunk for overlap and turned into years with the Gompertz
// doubling time. Changes from Pulse:
// - Zones: "zones 1–3" is Google's moderate minutes (40–59 % HRR ≈ ACSM moderate, Ekelund's MVPA
//   floor) and "zones 4–5" is vigorous + peak (≥ 60 % HRR ≈ ACSM vigorous, Lee 2022). Light minutes
//   (< 40 % HRR) are left out: Google's light zone can cover most of the waking day.
// - VO2 max is required (the spec builds Pulse Age on it) and weighs 0.5, as Pulse weighs Google's
//   daily estimate, since Protocol stores one VO2 max of unknown origin. With none in the 6-month
//   window, the newest one within a year is carried; with none in the year, it is estimated from
//   resting heart rate and age (vo2Estimate.ts). A measured value always wins.
// - Strength minutes come from Protocol's logged sessions, when the caller passes them.
// - SRI is sampled weekly inside the window rather than daily.
import { HEALTHSPAN } from './config'
import { ageOn, epochDay, mean as meanOf, shiftDate } from './days'
import { latestVo2max, piecewiseLinear, referenceVo2max, type Knots } from './fitnessLevel'
import { regularityFor } from './sleepRegularity'
import type { HealthContext, HealthDayInput, HealthProfile, Sex } from './types'
import { estimateVo2max, recentRestingHr } from './vo2Estimate'

/** One day's inputs; null or absent is no data. */
export interface HealthspanDay {
  date: string
  sleepHours?: number | null
  /** Trailing 7-day SRI, −100 to 100. */
  sri?: number | null
  /** Moderate minutes. */
  zone13Min?: number | null
  /** Vigorous + peak minutes. */
  zone45Min?: number | null
  strengthMin?: number | null
  steps?: number | null
  vo2max?: number | null
  restingHr?: number | null
  weightKg?: number | null
  bodyFatPct?: number | null
}

const lnHr = (rows: [number, number][]): Knots => rows.map(([x, hr]) => [x, Math.log(hr)] as const)

/** Dose-response curves (sources in Pulse's docs/algorithms/healthspan.md). */
export const curves = {
  // mL/kg/min. Kodama 2009 JAMA: RR 0.87 per 1 MET (3.5 mL/kg/min).
  vo2max: lnHr([
    [10, 1],
    [80, 0.87 ** (70 / 3.5)],
  ]),
  // bpm. Zhang 2016 CMAJ: RR 1.09 per 10 bpm from 45.
  restingHr: lnHr([
    [45, 1],
    [105, 1.09 ** 6],
  ]),
  // Steps/day. Paluch 2022 Lancet Public Health: quartile medians.
  steps: lnHr([
    [3553, 1],
    [5801, 0.6],
    [7842, 0.55],
    [10901, 0.47],
  ]),
  // Hours. Cappuccio 2010 Sleep.
  sleepHours: lnHr([
    [5, 1.12],
    [7, 1],
    [8, 1],
    [9, 1.3],
  ]),
  // SRI. Windred 2024 Sleep: quintile medians.
  sri: lnHr([
    [65.1, 1],
    [75.62, 0.8],
    [80.99, 0.75],
    [85.22, 0.72],
    [89.8, 0.7],
  ]),
  // Min/week. Ekelund 2019 BMJ: MVPA spline in min/day × 7.
  zone13: lnHr(
    (
      [
        [0, 1],
        [2, 0.89],
        [4, 0.79],
        [6, 0.7],
        [8, 0.62],
        [10, 0.56],
        [12, 0.5],
        [14, 0.46],
        [16, 0.43],
        [18, 0.41],
        [20, 0.4],
        [22, 0.4],
        [24, 0.39],
      ] as [number, number][]
    ).map(([perDay, hr]): [number, number] => [perDay * 7, hr]),
  ),
  // Min/week. Lee 2022 Circulation: vigorous, adjusted for moderate.
  zone45: lnHr([
    [0, 1],
    [112, 0.81],
    [225, 0.81 * 0.97],
  ]),
  // Min/week. Momma 2022 BJSM: J-shape, nadir at 40 min/week.
  strength: lnHr([
    [0, 1],
    [40, 0.83],
    [140, 1],
  ]),
  // Fat-free mass index, kg/m². Sedlmeier 2021 AJCN.
  leanMass: lnHr([
    [16.1, 1],
    [21.9, 0.7],
  ]),
} satisfies Record<string, Knots>

export type HealthspanInput = keyof typeof curves

/** The profile that scores Pulse Age = chronological age. */
export function referenceProfile(age: number, sex: Sex): Record<HealthspanInput, number> {
  const r = HEALTHSPAN.reference
  const p = HEALTHSPAN.stepsPlateau
  return {
    vo2max: referenceVo2max(age, sex),
    restingHr: r.restingHr,
    steps: age < 60 ? p.under60 : p.from60,
    sleepHours: r.sleepHours,
    sri: r.sri,
    zone13: r.zone13,
    zone45: r.zone45,
    strength: r.strength,
    leanMass: r.leanMass[sex],
  }
}

export interface HealthspanContribution {
  key: HealthspanInput
  /** Window value in the curve's units (weekly minutes for zones and strength, FFMI for lean mass). */
  value: number
  /** The same input over the last 30 days. */
  recent: number
  reference: number
  /** Signed years added to Pulse Age. */
  years: number
  state: FactorState
}

export type HealthspanResult =
  | { status: 'needs-vo2max' }
  | { status: 'needs-profile'; missing: ('sex' | 'date_of_birth')[] }
  | { status: 'insufficient-data'; terms: number; needed: number }
  | {
      status: 'ok'
      pulseAge: number
      age: number
      /** Pulse Age − age, clamped to ±15. */
      deltaYears: number
      /** 1 = ageing a year per year; below 1 is slower. */
      paceOfAging: number
      contributions: HealthspanContribution[]
      /** True when VO2 max came from before the 6-month window. */
      vo2maxCarried: boolean
      /** True when no VO2 max was measured in the year and it was estimated from resting heart rate and age. */
      vo2maxEstimated: boolean
      dataDays: number
      provisional: boolean
      paceProvisional: boolean
    }

type Summary = Partial<Record<HealthspanInput, number>>

const avg = (xs: (number | null | undefined)[]) =>
  meanOf(xs.filter((x): x is number => x != null && Number.isFinite(x))) ?? undefined

function summarize(days: readonly HealthspanDay[], heightCm: number | null): Summary {
  const week = (xs: (number | null | undefined)[]) => {
    const m = avg(xs)
    return m == null ? undefined : m * 7
  }
  const h2 = heightCm ? (heightCm / 100) ** 2 : null
  const s: Record<HealthspanInput, number | undefined> = {
    vo2max: avg(days.map((d) => d.vo2max)),
    restingHr: avg(days.map((d) => d.restingHr)),
    steps: avg(days.map((d) => d.steps)),
    sleepHours: avg(days.map((d) => d.sleepHours)),
    sri: avg(days.map((d) => d.sri)),
    zone13: week(days.map((d) => d.zone13Min)),
    zone45: week(days.map((d) => d.zone45Min)),
    strength: week(days.map((d) => d.strengthMin)),
    leanMass:
      h2 == null
        ? undefined
        : avg(
            days.map((d) =>
              d.weightKg != null && d.bodyFatPct != null
                ? (d.weightKg * (1 - d.bodyFatPct / 100)) / h2
                : null,
            ),
          ),
  }
  return Object.fromEntries(Object.entries(s).filter(([, v]) => v != null)) as Summary
}

function deltaAge(s: Summary, ref: Record<HealthspanInput, number>) {
  const cfg = HEALTHSPAN
  const all = Object.keys(curves) as HealthspanInput[]
  const present = all.filter((k) => s[k] != null)
  if (present.length < cfg.minTerms) return { terms: present.length, result: null }
  const toYears =
    (cfg.overlapShrink * (all.length / present.length)) / (Math.LN2 / cfg.doublingYears)
  const contributions = present.map((key) => {
    const value = s[key]!
    // Steps beyond the age plateau earn nothing more (Paluch 2022).
    const x = key === 'steps' ? Math.min(value, ref.steps) : value
    const lnHazard = piecewiseLinear(curves[key], x) - piecewiseLinear(curves[key], ref[key])
    return {
      key,
      value,
      reference: ref[key],
      years: lnHazard * (key === 'vo2max' ? cfg.vo2maxWeight : 1) * toYears,
    }
  })
  return {
    terms: present.length,
    result: { years: contributions.reduce((a, c) => a + c.years, 0), contributions },
  }
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

const hasInput = (d: HealthspanDay) => Object.entries(d).some(([k, v]) => k !== 'date' && v != null)

/**
 * Pulse Age over a set of prepared days (oldest or newest first, any order). Without a VO2 max in
 * the window, `carriedVo2max` (an older measurement) is used, else `estimatedVo2max`.
 */
export function healthspanFromDays(
  days: readonly HealthspanDay[],
  profile: { age: number; sex: Sex; heightCm: number | null },
  asOf: string,
  carriedVo2max: number | null = null,
  estimatedVo2max: number | null = null,
): HealthspanResult {
  const cfg = HEALTHSPAN
  const today = epochDay(asOf)
  const within = (n: number) =>
    days.filter((d) => {
      const e = epochDay(d.date)
      return e <= today && today - e < n
    })
  const sixMonths = within(cfg.ageWindowDays)
  const long = summarize(sixMonths, profile.heightCm)
  let vo2maxCarried = false
  let vo2maxEstimated = false
  if (long.vo2max == null && carriedVo2max != null) {
    long.vo2max = carriedVo2max
    vo2maxCarried = true
  } else if (long.vo2max == null && estimatedVo2max != null) {
    long.vo2max = estimatedVo2max
    vo2maxEstimated = true
  }
  if (long.vo2max == null) return { status: 'needs-vo2max' }
  const short = { ...long, ...summarize(within(cfg.paceWindowDays), profile.heightCm) }
  const ref = referenceProfile(profile.age, profile.sex)
  const a = deltaAge(long, ref)
  const b = deltaAge(short, ref)
  if (!a.result || !b.result)
    return { status: 'insufficient-data', terms: a.terms, needed: cfg.minTerms }

  const deltaYears = clamp(a.result.years, -cfg.clampYears, cfg.clampYears)
  const withData = sixMonths.filter(hasInput)
  const first = Math.min(...days.filter(hasInput).map((d) => epochDay(d.date)))
  return {
    status: 'ok',
    pulseAge: profile.age + deltaYears,
    age: profile.age,
    deltaYears,
    // Unclamped deltas, so a change still shows while Pulse Age sits at the clamp.
    paceOfAging: clamp(
      1 + (b.result.years - a.result.years) / cfg.paceScaleYears,
      cfg.paceMin,
      cfg.paceMax,
    ),
    contributions: a.result.contributions.map((c) => ({
      ...c,
      recent: short[c.key] ?? c.value,
      state: factorState(c.years),
    })),
    vo2maxCarried,
    vo2maxEstimated,
    dataDays: withData.length,
    provisional: withData.length < cfg.minDays,
    paceProvisional: today - first + 1 < cfg.ageWindowDays,
  }
}

/** Prepare Protocol's rows and profile for healthspanFromDays. */
export function healthspanDays(
  days: readonly HealthDayInput[],
  asOf: string,
  profile: HealthProfile,
  context: HealthContext = {},
): HealthspanDay[] {
  const from = shiftDate(asOf, -(HEALTHSPAN.ageWindowDays - 1))
  const inWindow = days.filter((d) => d.date >= from && d.date <= asOf)
  const map = new Map(days.map((d) => [d.date, d]))
  const weights = new Map((profile.weights ?? []).map((w) => [w.date, w]))
  const strength = context.strengthMinutesByDate
  const today = epochDay(asOf)
  const out: HealthspanDay[] = inWindow.map((d) => {
    const moderate = d.zone_moderate_min
    const hard =
      d.zone_vigorous_min == null && d.zone_peak_min == null
        ? null
        : (d.zone_vigorous_min ?? 0) + (d.zone_peak_min ?? 0)
    const sampled = (today - epochDay(d.date)) % HEALTHSPAN.sriEveryDays === 0
    const w = weights.get(d.date)
    return {
      date: d.date,
      sleepHours:
        d.sleep_minutes_asleep != null && d.sleep_minutes_asleep > 0
          ? d.sleep_minutes_asleep / 60
          : null,
      sri: sampled ? (regularityFor(map, d.date)?.sri ?? null) : null,
      zone13Min: moderate,
      zone45Min: hard,
      steps: d.steps,
      vo2max: d.vo2_max != null && d.vo2_max > 0 ? d.vo2_max : null,
      restingHr: d.resting_hr,
      weightKg: w?.kg ?? null,
      bodyFatPct: w?.body_fat_pct ?? null,
    }
  })
  // Strength: logged minutes on every day that has any other data (0 when none logged).
  if (strength) for (const d of out) if (hasInput(d)) d.strengthMin = strength[d.date] ?? 0
  // Weigh-ins on days without a health row still count for lean mass.
  for (const w of profile.weights ?? []) {
    if (w.date >= from && w.date <= asOf && !map.has(w.date)) {
      out.push({ date: w.date, weightKg: w.kg, bodyFatPct: w.body_fat_pct ?? null })
    }
  }
  return out
}

export function healthspan(
  days: readonly HealthDayInput[],
  asOf: string,
  profile: HealthProfile,
  context: HealthContext = {},
): HealthspanResult {
  const age = ageOn(profile.date_of_birth, asOf)
  const missing: ('sex' | 'date_of_birth')[] = []
  if (profile.sex !== 'male' && profile.sex !== 'female') missing.push('sex')
  if (age == null) missing.push('date_of_birth')
  const carried = latestVo2max(days, asOf)
  // No measurement in the year: estimate one from the latest resting heart rates in the window.
  const from = shiftDate(asOf, -(HEALTHSPAN.ageWindowDays - 1))
  const estimated = carried
    ? null
    : estimateVo2max(recentRestingHr(days.filter((d) => d.date >= from), asOf), age)
  if (!carried && estimated == null) return { status: 'needs-vo2max' }
  if (missing.length || age == null) return { status: 'needs-profile', missing }
  return healthspanFromDays(
    healthspanDays(days, asOf, profile, context),
    { age, sex: profile.sex as Sex, heightCm: profile.height_cm },
    asOf,
    carried?.value ?? null,
    estimated,
  )
}

// ── Factor copy (Pulse's healthspanFactor.ts) ────────────────────────────────

/** Years either side of zero that count as on track (Pulse). */
export const ON_TRACK_YEARS = 0.3

export type FactorState = 'outperforming' | 'on_track' | 'underperforming'

export function factorState(years: number): FactorState {
  if (years <= -ON_TRACK_YEARS) return 'outperforming'
  if (years >= ON_TRACK_YEARS) return 'underperforming'
  return 'on_track'
}
