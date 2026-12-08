import { db as defaultDb, type TrackerDB } from './db'
import { SYNCED_TABLES, type BaseRow, type TableName, type TableRows } from './types'

// All screen writes go through here: each change and its outbox entry commit together.

type NewRow<K extends TableName> = Omit<TableRows[K], keyof BaseRow> & { id?: string }
type Changes<K extends TableName> = Partial<Omit<TableRows[K], keyof BaseRow>>

let currentUserId: string | null = null
const writeListeners = new Set<() => void>()

export function setCurrentUserId(id: string | null) {
  currentUserId = id
}

export function getCurrentUserId(): string {
  if (!currentUserId) throw new Error('No signed-in user')
  return currentUserId
}

/** The sync engine subscribes to schedule a push shortly after any write. */
export function onLocalWrite(fn: () => void): () => void {
  writeListeners.add(fn)
  return () => writeListeners.delete(fn)
}

let lastStamp = 0
/** Strictly increasing timestamps, so rows written in the same millisecond keep their order. */
const nowIso = () => {
  const t = Math.max(Date.now(), lastStamp + 1)
  lastStamp = t
  return new Date(t).toISOString()
}

export function createRepo(db: TrackerDB = defaultDb) {
  const allTables = () => [...SYNCED_TABLES.map((t) => db.table(t)), db.outbox]

  /** Runs fn in one read-write transaction across every synced table and the outbox. */
  function transact<T>(fn: () => Promise<T>): Promise<T> {
    return db.transaction('rw', allTables(), fn).then((result) => {
      writeListeners.forEach((l) => l())
      return result
    })
  }

  async function enqueue(table: TableName, rowId: string) {
    await db.outbox.add({ table, row_id: rowId, queued_at: nowIso() })
  }

  async function insert<K extends TableName>(table: K, fields: NewRow<K>): Promise<TableRows[K]> {
    return transact(async () => {
      const now = nowIso()
      const row = {
        ...fields,
        id: fields.id ?? crypto.randomUUID(),
        user_id: getCurrentUserId(),
        created_at: now,
        updated_at: now,
        deleted_at: null,
        synced_at: null,
      } as TableRows[K]
      await db.synced(table).put(row)
      await enqueue(table, row.id)
      return row
    })
  }

  async function update<K extends TableName>(table: K, id: string, changes: Changes<K>) {
    return transact(async () => {
      const existing = await db.synced(table).get(id)
      if (!existing) throw new Error(`${table} ${id} not found`)
      const row = { ...existing, ...changes, updated_at: nowIso() } as TableRows[K]
      await db.synced(table).put(row)
      await enqueue(table, id)
      return row
    })
  }

  /** `at` lets a parent and its children share one deletion time, so they restore together. */
  async function softDelete(table: TableName, id: string, at?: string) {
    return transact(async () => {
      const existing = await db.synced(table).get(id)
      if (!existing || existing.deleted_at) return
      const now = at ?? nowIso()
      await db.synced(table).put({ ...existing, deleted_at: now, updated_at: nowIso() })
      await enqueue(table, id)
    })
  }

  async function restore(table: TableName, id: string) {
    return transact(async () => {
      const existing = await db.synced(table).get(id)
      if (!existing || !existing.deleted_at) return
      await db.synced(table).put({ ...existing, deleted_at: null, updated_at: nowIso() })
      await enqueue(table, id)
    })
  }

  return { transact, insert, update, softDelete, restore }
}

export const repo = createRepo()

/** Live rows only. Use inside useLiveQuery. */
export function notDeleted<T extends BaseRow>(row: T): boolean {
  return row.deleted_at === null
}
