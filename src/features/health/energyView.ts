// What Today's Energy card, the Energy screen and My Day's Fitbit rows decide before they draw. Pure.
import type { FitbitWorkout } from '../../db/types'
import type { EnergyDay } from '../../domain/health/energy'
import { matchWorkouts, type SessionLike } from '../../domain/health/fitbitWorkouts'

/** 2610 -> "2,610"; sign dropped. The grouping is fixed, so it reads the same on every phone. */
export const kcalText = (n: number): string => Math.round(Math.abs(n)).toLocaleString('en-GB')

/** Hidden workouts are the ones sent away with "Hide from Delta". */
export const visibleWorkouts = (rows: readonly FitbitWorkout[]): FitbitWorkout[] => rows.filter((w) => !w.hidden)

/** Each date's visible Fitbit workout kcal, summed. */
export function workoutKcalByDate(rows: readonly FitbitWorkout[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const w of visibleWorkouts(rows)) if (w.kcal != null) out[w.date] = (out[w.date] ?? 0) + w.kcal
  return out
}

/**
 * One day's visible Fitbit workouts against its finished Delta sessions: the ones with no session
 * (they get their own row), and the average heart rate each matched session borrows.
 */
export function splitFitbit(
  rows: readonly FitbitWorkout[],
  sessions: readonly SessionLike[],
): { extra: FitbitWorkout[]; bpmBySession: Map<string, number> } {
  const visible = visibleWorkouts(rows)
  const matched = matchWorkouts(visible, sessions)
  const bpmBySession = new Map<string, number>()
  for (const w of visible) {
    const s = matched.get(w.id)
    if (s && w.avg_hr != null) bpmBySession.set(s, Math.round(w.avg_hr))
  }
  return { extra: visible.filter((w) => !matched.has(w.id)), bpmBySession }
}

/** "38 min · 118 bpm avg · 212 kcal", leaving out what Fitbit didn't send. */
export function workoutSubline(w: Pick<FitbitWorkout, 'start_time' | 'end_time' | 'active_min' | 'avg_hr' | 'kcal'>): string {
  const span = (Date.parse(w.end_time) - Date.parse(w.start_time)) / 60000
  const min = Number.isFinite(span) && span > 0 ? span : w.active_min
  return [
    min != null && min > 0 ? `${Math.round(min)} min` : null,
    w.avg_hr != null ? `${Math.round(w.avg_hr)} bpm avg` : null,
    w.kcal != null ? `${kcalText(w.kcal)} kcal` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/**
 * What a day's energy has to show:
 * full (both sides), eaten-only (food but no burned data), food-off (burned, and the food log is
 * not allowed), pending (burned, food permission still being asked), no-log (burned, food allowed,
 * nothing logged), none.
 */
export type EnergyMode = 'full' | 'eaten-only' | 'food-off' | 'pending' | 'no-log' | 'none'

/** @param food the grant's food permission; undefined while it is being asked. A logged day shows its food whatever the grant says. */
export function energyMode(d: EnergyDay, food: boolean | undefined): EnergyMode {
  if (d.eaten != null && d.burned != null) return 'full'
  if (d.eaten != null) return 'eaten-only'
  if (d.burned == null) return 'none'
  return food === false ? 'food-off' : food === true ? 'no-log' : 'pending'
}

/** The signed balance as words: 470 under, 120 over, 0 even. */
export function balanceWords(balance: number): { n: string; word: 'under' | 'over' | 'even'; signed: string } {
  const n = kcalText(balance)
  if (Math.round(balance) === 0) return { n, word: 'even', signed: '0' }
  return balance < 0 ? { n, word: 'under', signed: `−${n}` } : { n, word: 'over', signed: `+${n}` }
}

/** The card's spoken label: "Energy: 2,140 eaten, 2,610 burned so far, 470 under". */
export function energySpoken(d: EnergyDay, mode: EnergyMode): string {
  const burned = d.burned != null ? `${kcalText(d.burned)} burned${d.partial ? ' so far' : ''}` : ''
  switch (mode) {
    case 'full': {
      const b = balanceWords(d.balance!)
      return `Energy: ${kcalText(d.eaten!)} eaten, ${burned}, ${b.word === 'even' ? 'even' : `${b.n} ${b.word}`}`
    }
    case 'eaten-only':
      return `Energy: ${kcalText(d.eaten!)} eaten, no burned data yet`
    case 'food-off':
      return `Energy: ${burned}, food log not allowed yet`
    case 'no-log':
      return `Energy: ${burned}, nothing logged in Fitbit yet`
    case 'pending':
      return `Energy: ${burned}`
    default:
      return 'Energy'
  }
}

/** The week chart's px per kcal: 0.05 normally, less when a bar would run out of its half of the chart. */
export function weekScale(days: readonly EnergyDay[], upPx: number, downPx: number): number {
  let over = 0
  let under = 0
  for (const d of days) {
    if (d.balance == null) continue
    if (d.balance > 0) over = Math.max(over, d.balance)
    else under = Math.max(under, -d.balance)
  }
  return Math.min(0.05, over > 0 ? upPx / over : Infinity, under > 0 ? downPx / under : Infinity)
}

/** The widest side across the week, so every day's Eaten and Burned bars read on one scale. */
export function sideScale(days: readonly EnergyDay[]): number {
  return Math.max(1, ...days.flatMap((d) => [d.eaten ?? 0, d.burned ?? 0]))
}

/**
 * The week chart's zero line and px per kcal. The half above zero is sized to the biggest "over" day, but never
 * less than 15% of the biggest "under" day, so a week of deficits doesn't leave dead space on top.
 */
export function weekLayout(days: readonly EnergyDay[], height: number, reserve = 26): { zero: number; px: number } {
  let over = 0
  let under = 0
  for (const d of days) {
    if (d.balance == null) continue
    if (d.balance > 0) over = Math.max(over, d.balance)
    else under = Math.max(under, -d.balance)
  }
  const up = Math.max(over, 0.15 * under)
  const room = height - reserve
  if (up + under === 0) return { zero: Math.round(room * 0.4), px: 0.05 }
  const px = Math.min(0.05, room / (up + under))
  return { zero: Math.round(up * px), px }
}
