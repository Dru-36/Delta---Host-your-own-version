import type { TrackerDB } from '../db/db'
import type { BaseRow, TableName } from '../db/types'

const time = (iso: string) => Date.parse(iso)

/**
 * Merges server rows into the local table. Last write wins on updated_at.
 * Rows with unpushed local changes are left alone; the push will win or lose on the server.
 * Returns how many rows were written.
 */
export async function mergeRemoteRows(db: TrackerDB, table: TableName, rows: BaseRow[]) {
  if (rows.length === 0) return 0
  return db.transaction('rw', db.table(table), db.outbox, async () => {
    const ids = rows.map((r) => r.id)
    const pending = new Set(
      (await db.outbox.where('row_id').anyOf(ids).toArray())
        .filter((e) => e.table === table)
        .map((e) => e.row_id),
    )
    const locals = await db.table<BaseRow, string>(table).bulkGet(ids)
    const toPut: BaseRow[] = []
    rows.forEach((remote, i) => {
      if (pending.has(remote.id)) return
      const local = locals[i]
      if (!local || time(remote.updated_at) >= time(local.updated_at)) toPut.push(remote)
    })
    await db.table(table).bulkPut(toPut)
    return toPut.length
  })
}
