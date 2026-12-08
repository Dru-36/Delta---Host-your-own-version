import { beforeEach, describe, expect, it } from 'vitest'
import { TrackerDB } from '../db/db'
import { createRepo, setCurrentUserId } from '../db/repo'
import type { Exercise } from '../db/types'
import { fakeRemote } from '../test/fakeRemote'
import { pull, purgeLocal, push, retryRejected, SyncEngine } from './engine'
import { normalizeRow } from './normalize'

let db: TrackerDB
let repo: ReturnType<typeof createRepo>
let n = 0

const exercise = (name: string) => ({
  name,
  tracking_type: 'weight_reps' as const,
  primary_muscle: 'chest',
  secondary_muscles: [],
  equipment: 'barbell',
  is_custom: true,
  archived: false,
})

beforeEach(() => {
  db = new TrackerDB(`test-${n++}`)
  repo = createRepo(db)
  setCurrentUserId('user-1')
})

describe('repo', () => {
  it('writes the row and its outbox entry together', async () => {
    const row = await repo.insert('exercise', exercise('Bench press'))
    expect(await db.synced('exercise').get(row.id)).toMatchObject({ name: 'Bench press', user_id: 'user-1' })
    expect(await db.outbox.toArray()).toMatchObject([{ table: 'exercise', row_id: row.id }])
  })

  it('rolls back the row when the transaction fails', async () => {
    await expect(
      repo.transact(async () => {
        await repo.insert('exercise', exercise('Squat'))
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')
    expect(await db.synced('exercise').count()).toBe(0)
    expect(await db.outbox.count()).toBe(0)
  })

  it('soft deletes and restores', async () => {
    const row = await repo.insert('exercise', exercise('Dip'))
    await repo.softDelete('exercise', row.id)
    expect((await db.synced('exercise').get(row.id))!.deleted_at).not.toBeNull()
    await repo.restore('exercise', row.id)
    expect((await db.synced('exercise').get(row.id))!.deleted_at).toBeNull()
    expect(await db.outbox.count()).toBe(3)
  })
})

describe('push', () => {
  it('sends each changed row once, then clears the outbox', async () => {
    const f = fakeRemote()
    const row = await repo.insert('exercise', exercise('Row'))
    await repo.update('exercise', row.id, { name: 'Barbell row' })
    await push(db, f.remote)
    expect(f.upserts).toEqual([{ table: 'exercise', ids: [row.id] }])
    expect(f.rows('exercise')[0]).toMatchObject({ name: 'Barbell row' })
    expect(await db.outbox.count()).toBe(0)
  })

  it('pushes parents before children regardless of write order', async () => {
    const f = fakeRemote()
    await repo.transact(async () => {
      const s = await repo.insert('workout_session', { routine_id: null, started_at: 'x', finished_at: null, note: null })
      const e = await repo.insert('exercise', exercise('Curl'))
      await repo.insert('session_exercise', { session_id: s.id, exercise_id: e.id, sort_order: 0, superset_group: null, note: null })
    })
    await push(db, f.remote)
    expect(f.upserts.map((u) => u.table)).toEqual(['exercise', 'workout_session', 'session_exercise'])
  })

  it('sets aside a row the server refuses and still sends the rest', async () => {
    const f = fakeRemote()
    const good = await repo.insert('exercise', exercise('Good'))
    const bad = await repo.insert('exercise', exercise('Bad'))
    const session = await repo.insert('workout_session', { routine_id: null, started_at: 'x', finished_at: null, note: null })
    f.refuse(bad.id)
    await push(db, f.remote)
    expect(f.rows('exercise').map((r) => r.id)).toEqual([good.id])
    expect(f.rows('workout_session').map((r) => r.id)).toEqual([session.id])
    expect(await db.outbox.count()).toBe(0)
    expect(await db.rejected.toArray()).toMatchObject([{ table: 'exercise', row_id: bad.id }])
  })

  it('sends a refused row again on retry and clears it once accepted', async () => {
    const f = fakeRemote()
    const bad = await repo.insert('exercise', exercise('Bad'))
    f.refuse(bad.id)
    await push(db, f.remote)
    f.accept(bad.id)
    await retryRejected(db)
    expect(await db.outbox.count()).toBe(1)
    await push(db, f.remote)
    expect(f.rows('exercise').map((r) => r.id)).toEqual([bad.id])
    expect(await db.rejected.count()).toBe(0)
  })

  it('clears a refused row once a later edit is accepted', async () => {
    const f = fakeRemote()
    const bad = await repo.insert('exercise', exercise('Bad'))
    f.refuse(bad.id)
    await push(db, f.remote)
    f.accept(bad.id)
    await repo.update('exercise', bad.id, { name: 'Fixed' })
    await push(db, f.remote)
    expect(await db.rejected.count()).toBe(0)
  })

  it('keeps the outbox when the server is unreachable', async () => {
    const f = fakeRemote()
    f.failUpserts(1)
    await repo.insert('exercise', exercise('Press'))
    await expect(push(db, f.remote)).rejects.toThrow()
    expect(await db.outbox.count()).toBe(1)
  })
})

describe('pull and merge', () => {
  it('brings in server rows and marks own pushed rows as synced', async () => {
    const f = fakeRemote()
    const row = await repo.insert('exercise', exercise('Lunge'))
    await push(db, f.remote)
    await pull(db, f.remote)
    expect((await db.synced('exercise').get(row.id))!.synced_at).not.toBeNull()
  })

  it('last write wins on updated_at', async () => {
    const f = fakeRemote()
    const row = await repo.insert('exercise', exercise('Old'))
    await push(db, f.remote)
    const newer: Exercise = { ...row, name: 'Newer', updated_at: new Date(Date.now() + 60_000).toISOString() }
    f.serverWrite('exercise', newer)
    await pull(db, f.remote)
    expect((await db.synced('exercise').get(row.id))!.name).toBe('Newer')

    const older: Exercise = { ...row, name: 'Stale', updated_at: '2020-01-01T00:00:00.000Z' }
    f.serverWrite('exercise', older)
    await pull(db, f.remote)
    expect((await db.synced('exercise').get(row.id))!.name).toBe('Newer')
  })

  it('never overwrites a row with unpushed local changes', async () => {
    const f = fakeRemote()
    const row = await repo.insert('exercise', exercise('Mine'))
    f.serverWrite('exercise', { ...row, name: 'Theirs', updated_at: new Date(Date.now() + 60_000).toISOString() })
    await pull(db, f.remote)
    expect((await db.synced('exercise').get(row.id))!.name).toBe('Mine')
  })

  it('only fetches rows changed since the last pull', async () => {
    const f = fakeRemote()
    await repo.insert('exercise', exercise('A'))
    await push(db, f.remote)
    await pull(db, f.remote)
    let calls = 0
    const counting = { ...f.remote, pullSince: async (...a: Parameters<typeof f.remote.pullSince>) => {
      const rows = await f.remote.pullSince(...a)
      if (a[0] === 'exercise') calls += rows.length
      return rows
    } }
    await pull(db, counting)
    // Only rows inside the small overlap window come back; never the whole table.
    expect(calls).toBeLessThanOrEqual(1)
  })
})

describe('purgeLocal', () => {
  it('removes rows deleted more than 30 days ago but keeps unpushed ones', async () => {
    const f = fakeRemote()
    const a = await repo.insert('exercise', exercise('A'))
    const b = await repo.insert('exercise', exercise('B'))
    await repo.softDelete('exercise', a.id)
    await push(db, f.remote)
    await repo.softDelete('exercise', b.id)
    await purgeLocal(db, new Date(Date.now() + 31 * 86_400_000))
    expect(await db.synced('exercise').get(a.id)).toBeUndefined()
    expect(await db.synced('exercise').get(b.id)).toBeDefined()
  })
})

describe('SyncEngine', () => {
  it('reports offline without touching the network', async () => {
    const f = fakeRemote()
    const engine = new SyncEngine({ db, remote: f.remote, isOnline: () => false })
    await repo.insert('exercise', exercise('A'))
    await engine.runNow()
    expect(engine.getState()).toBe('offline')
    expect(f.upserts).toHaveLength(0)
  })

  it('still pulls when the push fails', async () => {
    const f = fakeRemote()
    const engine = new SyncEngine({ db, remote: f.remote, isOnline: () => true })
    const theirs = { ...(await repo.insert('exercise', exercise('From the other phone'))) }
    await db.synced('exercise').clear()
    await db.outbox.clear()
    f.serverWrite('exercise', theirs)
    await repo.insert('exercise', exercise('Mine'))
    f.failUpserts(1)
    await engine.runNow()
    expect(engine.getState()).toBe('error')
    expect(await db.synced('exercise').get(theirs.id)).toBeDefined()
    expect(await db.outbox.count()).toBe(1)
  })

  it('drains the outbox once back online', async () => {
    const f = fakeRemote()
    let online = false
    const engine = new SyncEngine({ db, remote: f.remote, isOnline: () => online })
    await repo.insert('exercise', exercise('A'))
    await engine.runNow()
    online = true
    await engine.runNow()
    expect(engine.getState()).toBe('idle')
    expect(await db.outbox.count()).toBe(0)
    expect(f.rows('exercise')).toHaveLength(1)
  })
})

describe('normalizeRow', () => {
  it('turns numeric strings from Postgres back into numbers, leaving other text alone', () => {
    const row = normalizeRow({ id: 'x', weight_kg: '62.5', reps: 8, note: '12', distance_km: null } as never) as Record<string, unknown>
    expect(row).toMatchObject({ weight_kg: 62.5, reps: 8, note: '12', distance_km: null })
  })
})
