import type { SetType, TrackingType } from '../../db/types'
import type { SetValues } from '../../domain/workout/sets'

const num = (n: number) => String(Math.round(n * 100) / 100)

export function formatDuration(seconds: number | null): string {
  if (seconds === null) return '–'
  const m = Math.floor(seconds / 60)
  const s = Math.round(seconds % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

/** "80 × 8", "+10 × 12", "−20 × 8", "25:00 · 5 km" */
export function formatSet(s: Omit<SetValues, 'set_type'>, tracking: TrackingType): string {
  if (tracking === 'cardio') {
    const parts = []
    if (s.duration_seconds !== null) parts.push(formatDuration(s.duration_seconds))
    if (s.distance_km !== null) parts.push(`${num(s.distance_km)} km`)
    return parts.join(' · ') || '–'
  }
  if (s.reps === null) return '–'
  if (tracking === 'bodyweight') {
    if (!s.weight_kg) return `${s.reps} reps`
    return `${s.weight_kg > 0 ? '+' : '−'}${num(Math.abs(s.weight_kg))} × ${s.reps}`
  }
  return `${s.weight_kg === null ? '–' : num(s.weight_kg)} × ${s.reps}`
}

export const SET_TYPE_LABEL: Record<SetType, string> = {
  normal: 'Normal',
  warmup: 'Warm-up',
  drop: 'Drop set',
  failure: 'Failure',
}

/** What the set-number badge shows: W, D, F or the working-set number. */
export function setBadge(type: SetType, workingIndex: number): string {
  return type === 'warmup'
    ? 'W'
    : type === 'drop'
      ? 'D'
      : type === 'failure'
        ? 'F'
        : String(workingIndex)
}

export const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
export const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function formatVolume(kg: number) {
  return kg >= 10000 ? `${(kg / 1000).toFixed(1)} t` : `${Math.round(kg).toLocaleString()} kg`
}

/** "48 min", "1 h", "1 h 04 min". */
export function formatMinutes(mins: number) {
  mins = Math.round(mins)
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, '0')} min`
}

export function formatDurationLong(ms: number) {
  return formatMinutes(ms / 60000)
}

const sameYear = (d: Date, now: Date) => d.getFullYear() === now.getFullYear()

/**
 * One date style for the app, 24-hour, day before month, year only when it isn't this year.
 * Short: "Sat 31 Oct". Long: "Saturday 31 October". `time` adds " · 18:05".
 */
export function formatDate(
  d: Date,
  opts: { long?: boolean; weekday?: boolean; time?: boolean } = {},
  now = new Date(),
) {
  const { long = false, weekday = true, time = false } = opts
  const parts = [
    weekday ? d.toLocaleDateString('en-GB', { weekday: long ? 'long' : 'short' }) : '',
    d.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: long ? 'long' : 'short',
      ...(sameYear(d, now) ? {} : { year: 'numeric' }),
    }),
  ].filter(Boolean)
  const date = parts.join(' ')
  return time
    ? `${date} · ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })}`
    : date
}

/** "12 – 18 Oct", "28 Sep – 4 Oct". */
export function formatRange(a: Date, b: Date) {
  const month = (d: Date) => d.toLocaleDateString('en-GB', { month: 'short' })
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()} – ${b.getDate()} ${month(b)}`
    : `${a.getDate()} ${month(a)} – ${b.getDate()} ${month(b)}`
}
