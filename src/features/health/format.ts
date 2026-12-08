import type { LocalDate } from '../../domain/dates'
import { daysBetween, toLocalDate } from '../../domain/dates'
import { formatDate, formatMinutes } from '../workout/format'

/** 444 -> "7 h 24 min"; 45 -> "45 min"; 480 -> "8 h". The app-wide duration form. */
export const hm = formatMinutes

/** The route for a health screen, carrying the chosen day when it isn't today. */
export function healthPath(screen: 'recovery' | 'sleep' | 'strain' | 'monitor' | 'energy', date: LocalDate): string {
  return `/health/${screen}${date === toLocalDate() ? '' : `?date=${date}`}`
}

/**
 * How stale the newest stored day is, said plainly, or null when it is today (or there is none).
 * "yesterday", "3 days ago".
 */
export function staleSince(newest: LocalDate | undefined, today: LocalDate): string | null {
  if (!newest || newest >= today) return null
  const days = daysBetween(newest, today)
  return days === 1 ? 'yesterday' : `${days} days ago`
}

/** When a fetch ran: "14:05" today, else the day too ("Sat 24 Oct, 14:05"), so an old update can't pass for today's. */
export function updatedAt(iso: string, now = new Date()): string {
  const d = new Date(iso)
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
  if (toLocalDate(d) === toLocalDate(now)) return time
  return `${formatDate(d, {}, now)}, ${time}`
}

export const signed = (n: number, digits = 0) => {
  const t = Math.abs(n).toFixed(digits)
  return n > 0 ? `+${t}` : n < 0 ? `−${t}` : t
}
