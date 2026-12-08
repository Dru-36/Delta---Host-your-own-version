import type { SupabaseClient } from '@supabase/supabase-js'
import type { BaseRow, TableName } from '../db/types'
import { normalizeRow } from './normalize'
import { RowsRejected, type Remote } from './remote'

// Postgres errors caused by the row itself: data exceptions (22), integrity constraints (23)
// and row security (42501). Network, auth and schema errors are retried instead.
const rowError = (code: string | undefined) =>
  !!code && (code.startsWith('22') || code.startsWith('23') || code === '42501')

export function supabaseRemote(client: SupabaseClient): Remote {
  return {
    async upsert(table, rows) {
      // Without a session the request goes out as anon and row security refuses every row,
      // which would look like bad rows. Treat it as "not now" instead.
      if (!(await client.auth.getSession()).data.session) throw new Error('No session to sync with')
      // synced_at is assigned by a server trigger; never send the client's copy.
      const payload = rows.map(({ synced_at: _ignored, ...rest }) => rest)
      // Keyed per user on the server (migration 006), so fixed ids can't collide across accounts.
      const { error } = await client.from(table).upsert(payload, { onConflict: 'user_id,id' })
      if (error) throw rowError(error.code) ? new RowsRejected(error.message) : error
    },
    async pullSince(table: TableName, since, limit) {
      let q = client.from(table).select('*').order('synced_at', { ascending: true }).limit(limit)
      if (since) q = q.gt('synced_at', since)
      const { data, error } = await q
      if (error) throw error
      return ((data ?? []) as BaseRow[]).map(normalizeRow)
    },
  }
}
