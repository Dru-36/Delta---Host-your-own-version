import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { FitbitWorkout, HealthDay } from '../../db/types'
import type { LocalDate } from '../../domain/dates'

/** Live health_day rows from `fromDate` on, oldest first. Undefined while loading. */
export function useHealthDays(fromDate: LocalDate): HealthDay[] | undefined {
  return useLiveQuery(
    () =>
      db.health_day
        .where('date')
        .aboveOrEqual(fromDate)
        .filter((r) => r.deleted_at === null)
        .sortBy('date'),
    [fromDate],
  )
}

/** Live fitbit_workout rows from `fromDate` on (hidden ones included), oldest first. Undefined while loading. */
export function useFitbitWorkouts(fromDate: LocalDate): FitbitWorkout[] | undefined {
  return useLiveQuery(
    async () => {
      const rows = await db.fitbit_workout
        .where('date')
        .aboveOrEqual(fromDate)
        .filter((r) => r.deleted_at === null)
        .toArray()
      return rows.sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time))
    },
    [fromDate],
  )
}
