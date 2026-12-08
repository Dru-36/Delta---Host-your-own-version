// Derived from Pulse's src/core/algorithms/sleepPlanner.ts; see NOTICE.
// Tonight's sleep need (personal need, plus a strain adjustment and part of the debt) and the bedtimes
// that reach 100 %, 85 % and 70 % of it before the typical wake time. Changes from Pulse: strain is
// already on 0–21, there are no naps in Google's daily row, and tonight's debt repayment is capped.
import { PLANNER } from './config'
import { median, weekdayOfDate } from './days'

export interface WakeNight {
  /** YYYY-MM-DD of the wake day. */
  date: string
  /** Local wake time, minutes after midnight. */
  wakeMin: number
  /** Asleep ÷ in bed, 0–1, or null. */
  efficiency: number | null
}

export interface SleepPlannerInput {
  /** Personal need, hours. */
  needHours: number
  /** Today's strain so far, 0–21. */
  strain: number | null
  /** Mean daily strain over the prior 28 days, 0–21. */
  meanStrain28: number | null
  /** Current sleep debt, minutes. */
  debtMin: number
  /** Recent nights, oldest first; the last PLANNER.windowNights are used. */
  nights: readonly WakeNight[]
  /** YYYY-MM-DD of the morning being planned for (tomorrow). */
  wakeDate: string
}

export interface BedtimePlan {
  /** 1, 0.85 or 0.7. */
  share: number
  sleepMin: number
  inBedMin: number
  /** Minutes from the wake day's midnight; negative is the evening before (−80 is 22:40). */
  bedtimeMin: number
  /** "22:40". */
  bedtime: string
}

export interface SleepPlan {
  needMin: number
  parts: { baselineMin: number; strainMin: number; debtMin: number }
  /** Typical wake time, minutes after midnight; null without nights. */
  wakeMin: number | null
  weekend: boolean
  efficiency: number
  /** 100 % first (earliest bedtime); empty without a wake time. */
  plans: BedtimePlan[]
}

const isWeekend = (date: string) => [0, 6].includes(weekdayOfDate(date))

/** Minutes from midnight (any sign) → "HH:MM" on a 24-hour clock. */
export function clockLabel(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export function sleepPlan(input: SleepPlannerInput): SleepPlan {
  const strainAbove =
    input.strain != null && input.meanStrain28 != null
      ? Math.max(0, input.strain - input.meanStrain28)
      : 0
  const parts = {
    baselineMin: input.needHours * 60,
    strainMin: strainAbove * PLANNER.hoursPerStrainPoint * 60,
    debtMin: Math.min(PLANNER.maxDebtRepayMin, Math.max(0, input.debtMin) * PLANNER.debtRepayShare),
  }
  const needMin = Math.max(0, parts.baselineMin + parts.strainMin + parts.debtMin)

  const recent = input.nights.slice(-PLANNER.windowNights)
  const weekend = isWeekend(input.wakeDate)
  const sameKind = recent.filter((n) => isWeekend(n.date) === weekend)
  // No night of tomorrow's kind yet: every recent night.
  const wakeMin = median((sameKind.length ? sameKind : recent).map((n) => n.wakeMin))
  const efficiency =
    median(
      recent.flatMap((n) => (n.efficiency != null && n.efficiency > 0 ? [n.efficiency] : [])),
    ) ?? PLANNER.defaultEfficiency

  const plans: BedtimePlan[] =
    wakeMin == null
      ? []
      : PLANNER.shares.map((share) => {
          const sleepMin = share * needMin
          const inBedMin = sleepMin / efficiency
          const bedtimeMin = wakeMin - inBedMin
          return { share, sleepMin, inBedMin, bedtimeMin, bedtime: clockLabel(bedtimeMin) }
        })
  return { needMin, parts, wakeMin, weekend, efficiency, plans }
}
