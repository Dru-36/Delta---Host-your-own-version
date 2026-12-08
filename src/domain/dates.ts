// Local calendar dates as 'YYYY-MM-DD' text, so a day never shifts with time zone.

export type LocalDate = string

const pad = (n: number) => String(n).padStart(2, '0')

export function toLocalDate(d: Date = new Date()): LocalDate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function parseLocalDate(s: LocalDate): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y!, m! - 1, d!)
}

export function addDays(s: LocalDate, days: number): LocalDate {
  const d = parseLocalDate(s)
  d.setDate(d.getDate() + days)
  return toLocalDate(d)
}

/** Whole days from a to b (b − a). */
export function daysBetween(a: LocalDate, b: LocalDate): number {
  const ms = parseLocalDate(b).getTime() - parseLocalDate(a).getTime()
  return Math.round(ms / 86_400_000)
}

/** 0 = Sunday … 6 = Saturday, matching Date.getDay(). */
export function weekdayOf(s: LocalDate): number {
  return parseLocalDate(s).getDay()
}

export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

/** "4 Oct" in the phone's locale. */
export const shortDate = (d: LocalDate) => parseLocalDate(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
