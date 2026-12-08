import { v5 as uuidv5 } from 'uuid'
import { db as defaultDb, type TrackerDB } from './db'
import { getCurrentUserId } from './repo'
import type { Exercise } from './types'

// Fixed namespace so a seed row gets the same id on every device and reinstall.
const SEED_NAMESPACE = '6f1d6c1e-4a7b-4f0e-9a51-2a7d0c3b8e44'
// Seed rows are dated in the past, so any edit (local or from the server) always wins.
const SEED_TIME = '2000-01-01T00:00:00.000Z'
const SEED_VERSION = 1

export const seedId = (key: string) => uuidv5(key, SEED_NAMESPACE)

interface SeedExercise {
  key: string
  name: string
  tracking_type: Exercise['tracking_type']
  primary_muscle: string
  secondary_muscles: string[]
  equipment: string | null
  popular: boolean
}

/** Adds seed exercises that aren't on this device yet. Safe to run on every start. */
export async function seedExercises(db: TrackerDB = defaultDb) {
  const done = (await db.meta.get('seed:exercises'))?.value
  if (done === SEED_VERSION) return
  const { exercises } = (await import('../../seed/exercises.json')).default as { exercises: SeedExercise[] }
  const user_id = getCurrentUserId()
  await db.transaction('rw', db.exercise, db.outbox, db.meta, async () => {
    const rows: Exercise[] = exercises.map((e) => ({
      id: seedId(e.key),
      user_id,
      created_at: SEED_TIME,
      updated_at: SEED_TIME,
      deleted_at: null,
      synced_at: null,
      name: e.name,
      tracking_type: e.tracking_type,
      primary_muscle: e.primary_muscle,
      secondary_muscles: e.secondary_muscles,
      equipment: e.equipment,
      is_custom: false,
      archived: false,
    }))
    const existing = await db.exercise.bulkGet(rows.map((r) => r.id))
    const fresh = rows.filter((_, i) => !existing[i])
    await db.exercise.bulkAdd(fresh)
    const queued_at = new Date().toISOString()
    await db.outbox.bulkAdd(fresh.map((r) => ({ table: 'exercise' as const, row_id: r.id, queued_at })))
    await db.meta.put({ key: 'popular-exercises', value: exercises.filter((e) => e.popular).map((e) => seedId(e.key)) })
    await db.meta.put({ key: 'seed:exercises', value: SEED_VERSION })
  })
}
