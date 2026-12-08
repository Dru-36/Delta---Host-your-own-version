import { db as defaultDb, type TrackerDB } from './db'
import { SYNCED_TABLES, type BaseRow } from './types'

export const LOCAL_USER_ID = '00000000-0000-0000-0000-000000000000'

/** Re-owns rows created in local-only mode and queues them for upload. */
export async function claimLocalRows(userId: string, db: TrackerDB = defaultDb) {
  if (userId === LOCAL_USER_ID) return
  await db.transaction('rw', [...SYNCED_TABLES.map((t) => db.table(t)), db.outbox], async () => {
    const queued_at = new Date().toISOString()
    for (const table of SYNCED_TABLES) {
      const rows = await db
        .table<BaseRow, string>(table)
        .filter((r) => r.user_id === LOCAL_USER_ID)
        .toArray()
      if (rows.length === 0) continue
      await db.table(table).bulkPut(rows.map((r) => ({ ...r, user_id: userId })))
      await db.outbox.bulkAdd(rows.map((r) => ({ table, row_id: r.id, queued_at })))
    }
  })
}
