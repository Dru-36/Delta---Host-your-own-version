// Activity on Today: steps against a daily goal and your usual, Active Zone Minutes for the week,
// and the week's steps day by day. Pure.
import { addDays, weekdayOf, type LocalDate } from '../dates'

export const ACTIVITY = {
  /** Steps goal when Settings has none. */
  defaultStepsGoal: 10_000,
  /** Weekly Active Zone Minutes target (WHO's 150 minutes of moderate activity, as Fitbit uses). */
  azmWeeklyTarget: 150,
  /** Prior days that make up "usual". */
  usualWindowDays: 30,
  /** Prior days with steps needed before "usual" is shown. */
  minUsualDays: 7,
  /** "Usual" is rounded to this many steps. */
  usualRoundTo: 100,
  /** Range the steps goal setting accepts. */
  minGoal: 1_000,
  maxGoal: 100_000,
} as const

/** The fields of a health_day row this needs. */
export interface ActivityInput {
  date: LocalDate
  steps: number | null
  active_zone_minutes: number | null
}

export interface ActivityWeekDay {
  date: LocalDate
  steps: number | null
  met: boolean
  /** The day being viewed. */
  isDate: boolean
  /** After today: nothing to show yet. */
  future: boolean
}

export interface ActivityDay {
  /** Steps on the date, or null without data. */
  steps: number | null
  goal: number
  /** steps ÷ goal for the bar, 0–1. */
  pct: number
  met: boolean
  /** Mean steps over up to 30 prior days that have steps, rounded to 100; null with fewer than 7. */
  usual: number | null
  /** Active Zone Minutes from Monday through the date. */
  azmWeek: number
  azmTarget: number
  /** Monday to Sunday of the date's week. */
  week: ActivityWeekDay[]
}

const finite = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n)

/** The steps goal in force: the setting when it's in range, else the default. */
export function stepsGoal(setting: number | null | undefined): number {
  return finite(setting) && setting >= ACTIVITY.minGoal && setting <= ACTIVITY.maxGoal ? Math.round(setting) : ACTIVITY.defaultStepsGoal
}

export function activityDay(days: ActivityInput[], date: LocalDate, today: LocalDate, goal: number): ActivityDay {
  const byDate = new Map(days.map((d) => [d.date, d]))
  const stepsOn = (d: LocalDate) => {
    const v = byDate.get(d)?.steps
    return finite(v) ? v : null
  }

  const steps = stepsOn(date)
  const met = steps !== null && steps >= goal

  const prior: number[] = []
  for (let i = 1; i <= ACTIVITY.usualWindowDays; i++) {
    const v = stepsOn(addDays(date, -i))
    if (v !== null) prior.push(v)
  }
  const usual =
    prior.length >= ACTIVITY.minUsualDays
      ? Math.round(prior.reduce((a, b) => a + b, 0) / prior.length / ACTIVITY.usualRoundTo) * ACTIVITY.usualRoundTo
      : null

  const wd = weekdayOf(date)
  const monday = addDays(date, wd === 0 ? -6 : 1 - wd)
  const week: ActivityWeekDay[] = []
  let azmWeek = 0
  for (let i = 0; i < 7; i++) {
    const d = addDays(monday, i)
    const future = d > today
    const s = future ? null : stepsOn(d)
    week.push({ date: d, steps: s, met: s !== null && s >= goal, isDate: d === date, future })
    const azm = byDate.get(d)?.active_zone_minutes
    if (d <= date && finite(azm)) azmWeek += azm
  }

  return {
    steps,
    goal,
    pct: steps === null || goal <= 0 ? 0 : Math.min(1, steps / goal),
    met,
    usual,
    azmWeek: Math.round(azmWeek),
    azmTarget: ACTIVITY.azmWeeklyTarget,
    week,
  }
}

/** True when any day in the list has steps: without that, Today shows no Activity card. */
export function hasSteps(days: ActivityInput[]): boolean {
  return days.some((d) => finite(d.steps))
}
