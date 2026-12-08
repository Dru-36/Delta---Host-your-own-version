// Every tunable constant from the PRD lives here.

export const MAINTENANCE = {
  trendSmoothing: 0.1,
  windowDays: 21,
  stepFraction: 0.5,
  weeklyCapKcal: 150,
  roundToKcal: 10,
  minCompleteFoodDays: 14,
  minWeighIns: 10,
  kcalPerKg: 7700,
  minPlausibleKcal: 1200,
  maxPlausibleKcal: 4500,
} as const

/** The weekly check-in opens on this weekday (0 = Sunday … 5 = Friday) from this local hour. */
export const CHECK_IN = { weekday: 5, hour: 18 } as const

export const ACTIVITY_FACTORS = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  very_active: 1.725,
} as const

export const DEFAULT_MACROS = {
  proteinGPerKg: 1.8,
  fatFractionOfKcal: 0.25,
} as const

/**
 * Goals: the planned weekly change as a percentage of trend weight, and the choices offered.
 * A cut raises the default protein, which helps keep muscle in a deficit. The calorie target
 * never drops below resting energy or `minTargetKcal`, whichever is higher.
 */
export const GOAL = {
  cut: { defaultPct: 0.5, options: [0.25, 0.5, 0.75, 1] },
  gain: { defaultPct: 0.25, options: [0.1, 0.25, 0.5] },
  cutProteinGPerKg: 2.0,
  minTargetKcal: 1200,
} as const

export const KEYPAD = {
  weightStepKg: 2.5,
  repStep: 1,
} as const

/**
 * Double progression. Without a rep range from the routine, reps climb to `defaultRepMax`,
 * then the weight goes up one step and reps restart at `defaultRepMin`.
 */
export const OVERLOAD = { defaultRepMin: 8, defaultRepMax: 12 } as const

/**
 * Effort as reps in reserve. When every working set reached the top of the range with at least
 * `easyRir` reps left, the next target adds `easyWeightSteps` weight steps instead of one.
 */
export const EFFORT = { options: [0, 1, 2, 3, 4, 5], easyRir: 3, easyWeightSteps: 2 } as const


/** Plate maths for barbell lifts: a 20 kg bar and the plates a commercial gym usually has. */
export const PLATES = {
  barKg: 20,
  platesKg: [25, 20, 15, 10, 5, 2.5, 1.25],
} as const

/**
 * Warm-up ramps as a fraction of the working weight, with reps. Barbell lifts start with the
 * empty bar; other equipment ramps in two steps. Weights round down to the keypad step.
 */
export const WARMUP = {
  barbell: { barReps: 10, steps: [[0.4, 5], [0.6, 3], [0.8, 2]] },
  other: { steps: [[0.5, 8], [0.75, 4]] },
} as const

/**
 * A lift has stalled when its best estimated 1RM in the last `sessions` sessions hasn't beaten
 * the best of the `sessions` before them, while you're still lifting near that weight. The
 * suggested deload is `deloadFraction` of the last working weight.
 */
export const STALL = { sessions: 3, deloadFraction: 0.9, stillHeavyFraction: 0.95 } as const

/**
 * Finish summary. A change within `levelFraction` of last time reads as level. A workout without
 * a routine is compared with the latest earlier one sharing at least `minExerciseOverlap` of
 * the exercises of whichever of the two has more.
 */
export const SUMMARY = { levelFraction: 0.03, minExerciseOverlap: 0.5 } as const

/** Working sets credited to each secondary muscle, as a share of the primary muscle's. */
export const MUSCLES = { secondaryWeight: 0.5 } as const

export const EPLEY = { minReps: 1, maxReps: 12 } as const

/**
 * Daily streak. Rest days per Monday-to-Sunday week are capped so rest stays planned. Freezes
 * cover the first missed days of each calendar month and don't carry over.
 */
export const STREAK = { restPerWeek: 2, freezesPerMonth: 2 } as const

export const LIMITS = {
  maxActiveRoutines: 10,
  softDeleteRetentionDays: 30,
} as const

export const SYNC = {
  writeDebounceMs: 3000,
  pullOverlapMs: 5000,
  pageSize: 500,
  backoffBaseMs: 2000,
  backoffMaxMs: 5 * 60 * 1000,
} as const
