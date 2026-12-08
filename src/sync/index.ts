import { useSyncExternalStore } from 'react'
import { supabase } from '../auth/supabase'
import { db } from '../db/db'
import { onLocalWrite } from '../db/repo'
import { SYNC } from '../domain/config'
import { purgeLocal, retryRejected, SyncEngine, type SyncState } from './engine'
import { supabaseRemote } from './supabaseRemote'

export const engine = supabase ? new SyncEngine({ db, remote: supabaseRemote(supabase) }) : null

let started = false

/** Wires every sync trigger. Called once after sign-in. */
export function startSync() {
  if (started) return
  started = true
  void purgeLocal(db)
  if (!engine) return
  engine.request(0)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') engine.request(0)
  })
  window.addEventListener('online', () => engine.request(0))
  window.addEventListener('offline', () => void engine.runNow())
  onLocalWrite(() => engine.request(SYNC.writeDebounceMs))
}

/** Queues every refused change again and syncs now. */
export async function retryRejectedChanges() {
  await retryRejected(db)
  engine?.request(0)
}

const noop = () => () => {}

export function useSyncState(): SyncState | 'local' {
  return useSyncExternalStore(
    engine ? (cb) => engine.subscribe(cb) : noop,
    () => engine?.getState() ?? 'local',
  )
}
