import { addDays, weekdayOf, type LocalDate } from '../../domain/dates'

/** Monday of the week that contains `date`. Training weeks start on Monday. */
export function mondayOf(date: LocalDate): LocalDate {
  const wd = weekdayOf(date)
  return addDays(date, wd === 0 ? -6 : 1 - wd)
}

export function weekOf(monday: LocalDate): LocalDate[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}
