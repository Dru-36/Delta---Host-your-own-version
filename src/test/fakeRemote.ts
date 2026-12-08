import type { BaseRow, TableName } from '../db/types'
import { RowsRejected, type Remote } from '../sync/remote'

/** In-memory server that assigns a strictly increasing synced_at, like the Postgres trigger. */
export function fakeRemote() {
  const tables = new Map<TableName, Map<string, BaseRow>>()
  let clock = Date.parse('2026-01-01T00:00:00Z')
  let failNext = 0
  const refused = new Set<string>()
  const upserts: { table: TableName; ids: string[] }[] = []

  const tbl = (t: TableName) => {
    if (!tables.has(t)) tables.set(t, new Map())
    return tables.get(t)!
  }

  const remote: Remote = {
    async upsert(table, rows) {
      if (failNext > 0) {
        failNext--
        throw new Error('network down')
      }
      // Like Postgres: one bad row fails the whole statement.
      if (rows.some((r) => refused.has(r.id)))
        throw new RowsRejected('new row violates row-level security policy')
      upserts.push({ table, ids: rows.map((r) => r.id) })
      for (const r of rows) {
        clock += 1000
        tbl(table).set(r.id, { ...r, synced_at: new Date(clock).toISOString() })
      }
    },
    async pullSince(table, since, limit) {
      return [...tbl(table).values()]
        .filter((r) => !since || Date.parse(r.synced_at!) > Date.parse(since))
        .sort((a, b) => Date.parse(a.synced_at!) - Date.parse(b.synced_at!))
        .slice(0, limit)
    },
  }

  return {
    remote,
    upserts,
    rows: (t: TableName) => [...tbl(t).values()],
    /** Simulates a write made on the server side (e.g. another device). */
    serverWrite<T extends BaseRow>(t: TableName, row: T) {
      clock += 1000
      tbl(t).set(row.id, { ...row, synced_at: new Date(clock).toISOString() })
    },
    failUpserts(n: number) {
      failNext = n
    },
    /** The server refuses these rows until `accept` is called. */
    refuse(...ids: string[]) {
      ids.forEach((id) => refused.add(id))
    },
    accept(...ids: string[]) {
      ids.forEach((id) => refused.delete(id))
    },
  }
}
