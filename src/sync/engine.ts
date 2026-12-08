import type { TrackerDB } from '../db/db'
import { SYNCED_TABLES, type BaseRow, type RejectedEntry, type TableName } from '../db/types'
import { LIMITS, SYNC } from '../domain/config'
import { mergeRemoteRows } from './merge'
import { RowsRejected, type Remote } from './remote'

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error'

const lastPullKey = (t: TableName) => `lastPull:${t}`

/** Pushes every outbox entry queued so far. Entries added mid-push stay for the next run. */
export async function push(db: TrackerDB, remote: Remote) {
  const entries = await db.outbox.orderBy('seq').toArray()
  if (entries.length === 0) return
  // Parents before children: walk tables in dependency order, not raw outbox order.
  for (const table of SYNCED_TABLES) {
    const forTable = entries.filter((e) => e.table === table)
    if (forTable.length === 0) continue
    const ids = [...new Set(forTable.map((e) => e.row_id))]
    const rows = (await db.table<BaseRow, string>(table).bulkGet(ids)).filter(
      (r): r is BaseRow => r !== undefined,
    )
    const rejected: RejectedEntry[] = []
    for (let i = 0; i < rows.length; i += SYNC.pageSize) {
      rejected.push(...(await upsertPage(remote, table, rows.slice(i, i + SYNC.pageSize))))
    }
    const refused = new Set(rejected.map((r) => r.row_id))
    await db.transaction('rw', db.outbox, db.rejected, async () => {
      await db.outbox.bulkDelete(forTable.map((e) => e.seq!))
      await db.rejected.bulkDelete(rows.filter((r) => !refused.has(r.id)).map((r) => [table, r.id] as [TableName, string]))
      await db.rejected.bulkPut(rejected)
    })
  }
}

/**
 * Sends one page. If the server refuses it because of its contents, sends the rows one at a
 * time so the good ones still go through, and returns the ones it refused.
 */
async function upsertPage(remote: Remote, table: TableName, rows: BaseRow[]): Promise<RejectedEntry[]> {
  try {
    await remote.upsert(table, rows)
    return []
  } catch (err) {
    if (!(err instanceof RowsRejected)) throw err
  }
  const rejected: RejectedEntry[] = []
  for (const row of rows) {
    try {
      await remote.upsert(table, [row])
    } catch (err) {
      if (!(err instanceof RowsRejected)) throw err
      rejected.push({ table, row_id: row.id, error: err.message, rejected_at: new Date().toISOString() })
    }
  }
  return rejected
}

/** Puts every refused change back in the outbox for another try. */
export async function retryRejected(db: TrackerDB) {
  await db.transaction('rw', db.outbox, db.rejected, async () => {
    const all = await db.rejected.toArray()
    const queued_at = new Date().toISOString()
    await db.outbox.bulkAdd(all.map((r) => ({ table: r.table, row_id: r.row_id, queued_at })))
    await db.rejected.clear()
  })
}

/** Pulls every row changed on the server since the last pull, table by table. */
export async function pull(db: TrackerDB, remote: Remote) {
  for (const table of SYNCED_TABLES) {
    const stored = (await db.meta.get(lastPullKey(table)))?.value as string | undefined
    // Step back a few seconds in case a transaction committed out of order.
    let cursor = stored ? new Date(Date.parse(stored) - SYNC.pullOverlapMs).toISOString() : null
    let newest = stored ?? null
    for (;;) {
      const rows = await remote.pullSince(table, cursor, SYNC.pageSize)
      await mergeRemoteRows(db, table, rows)
      const last = rows.at(-1)?.synced_at
      if (last && (!newest || Date.parse(last) > Date.parse(newest))) newest = last
      if (rows.length < SYNC.pageSize || !last) break
      cursor = last
    }
    if (newest) await db.meta.put({ key: lastPullKey(table), value: newest })
  }
}

/** Hard-deletes local rows soft-deleted more than 30 days ago that are already on the server. */
export async function purgeLocal(db: TrackerDB, now = new Date()) {
  const cutoff = new Date(now.getTime() - LIMITS.softDeleteRetentionDays * 86_400_000).toISOString()
  for (const table of SYNCED_TABLES) {
    await db.transaction('rw', db.table(table), db.outbox, async () => {
      const pending = new Set(
        (await db.outbox.where('table').equals(table).toArray()).map((e) => e.row_id),
      )
      const old = await db
        .table<BaseRow, string>(table)
        .where('deleted_at')
        .below(cutoff)
        .filter((r) => !pending.has(r.id))
        .primaryKeys()
      await db.table(table).bulkDelete(old)
    })
  }
}

interface EngineOptions {
  db: TrackerDB
  remote: Remote
  isOnline?: () => boolean
}

/** Schedules push-then-pull runs, coalesces requests and backs off on failure. */
export class SyncEngine {
  private state: SyncState = 'idle'
  private listeners = new Set<(s: SyncState) => void>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private running = false
  private rerun = false
  private failures = 0
  private readonly isOnline: () => boolean

  constructor(private opts: EngineOptions) {
    this.isOnline = opts.isOnline ?? (() => navigator.onLine)
  }

  getState() {
    return this.state
  }

  subscribe(fn: (s: SyncState) => void) {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }

  private setState(s: SyncState) {
    this.state = s
    this.listeners.forEach((l) => l(s))
  }

  /** Request a sync after `delayMs`. An earlier pending request wins. */
  request(delayMs = 0) {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = null
      void this.runNow()
    }, delayMs)
  }

  async runNow(): Promise<void> {
    if (this.running) {
      this.rerun = true
      return
    }
    if (!this.isOnline()) {
      this.setState('offline')
      return
    }
    this.running = true
    this.setState('syncing')
    try {
      // A failed push mustn't stop the pull: rows waiting to go up are left alone by the merge.
      let pushError: unknown = null
      try {
        await push(this.opts.db, this.opts.remote)
      } catch (err) {
        pushError = err
      }
      await pull(this.opts.db, this.opts.remote)
      if (pushError) throw pushError
      this.failures = 0
      this.setState('idle')
    } catch (err) {
      console.warn('sync failed', err)
      this.failures++
      this.setState(this.isOnline() ? 'error' : 'offline')
      const backoff = Math.min(SYNC.backoffBaseMs * 2 ** (this.failures - 1), SYNC.backoffMaxMs)
      this.request(backoff * (0.5 + Math.random() / 2))
    } finally {
      this.running = false
    }
    if (this.rerun) {
      this.rerun = false
      await this.runNow()
    }
  }
}
