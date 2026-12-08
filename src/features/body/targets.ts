import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import type { Target } from '../../db/types'
import type { LocalDate } from '../../domain/dates'

/** The target in force on `date`: the latest one effective on or before it. */
export function useTargetFor(date: LocalDate): Target | null | undefined {
  return useLiveQuery(async () => {
    const rows = (await db.target.where('effective_date').belowOrEqual(date).toArray()).filter((t) => t.deleted_at === null)
    rows.sort((a, b) => b.effective_date.localeCompare(a.effective_date) || b.created_at.localeCompare(a.created_at))
    return rows[0] ?? null
  }, [date])
}
