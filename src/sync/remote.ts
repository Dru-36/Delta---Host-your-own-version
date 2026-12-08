import type { BaseRow, TableName } from '../db/types'

/**
 * The server refused rows because of what's in them (a constraint, a bad value, row security),
 * so sending them again unchanged will fail the same way. Anything else is worth retrying.
 */
export class RowsRejected extends Error {}

/** What the sync engine needs from the server. Supabase implements it; tests mock it. */
export interface Remote {
  /** Throws RowsRejected when the rows themselves are the problem. */
  upsert(table: TableName, rows: BaseRow[]): Promise<void>
  /** Rows with synced_at strictly after `since` (or all if null), ordered by synced_at. */
  pullSince(table: TableName, since: string | null, limit: number): Promise<BaseRow[]>
  /** Hard-deletes the user's rows soft-deleted before `cutoff`. */
  purgeDeletedBefore?(table: TableName, cutoff: string): Promise<void>
}
