import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db'

/** The unfinished, undeleted session, if any. There is at most one. */
export function useActiveSession() {
  return useLiveQuery(async () => {
    const sessions = await db
      .synced('workout_session')
      .orderBy('started_at')
      .reverse()
      .filter((s) => s.finished_at === null && s.deleted_at === null)
      .first()
    return sessions ?? null
  })
}

export function usePendingChanges() {
  return useLiveQuery(() => db.outbox.count(), [], 0)
}

/** Changes the server refused, newest first. */
export function useRejectedChanges() {
  return useLiveQuery(async () => (await db.rejected.toArray()).sort((a, b) => b.rejected_at.localeCompare(a.rejected_at)), [], [])
}
