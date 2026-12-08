import { Link } from 'react-router'
import { supabase } from '../../auth/supabase'
import { updatedAt } from './format'
import { refreshHealth } from './sync'
import { useHealthSyncing, useHealthSyncNote } from './useHealth'

const action = 'press hit-y min-h-11 shrink-0 rounded-xl px-2 text-[13px] font-medium text-accent active:bg-surface-2'

/**
 * How fresh the Fitbit data is, with Refresh: "Updated 09:42", "Updating…", or "Couldn't update"
 * with Retry. Nothing in local-only mode, where there is nothing to fetch. `onlyWhenNeeded` (Today)
 * hides it unless the last fetch failed.
 */
export function HealthSyncLine({ onlyWhenNeeded = false }: { onlyWhenNeeded?: boolean }) {
  const note = useHealthSyncNote()
  const syncing = useHealthSyncing()
  if (!supabase || note === undefined) return null
  // On Today the line earns its place only when something is off. A run in progress is the pull-to-refresh indicator's job.
  if (onlyWhenNeeded && (syncing || !note || note.ok)) return null

  const notConnected = !syncing && note && !note.ok && note.error === 'not_connected'
  const text = syncing
    ? 'Updating…'
    : !note
      ? 'Not updated yet'
      : note.ok
        ? `Updated ${updatedAt(note.okAt ?? note.at)}`
        : notConnected
          ? 'Google Health isn’t connected'
          : `Couldn’t update${note.okAt ? ` · last ${updatedAt(note.okAt)}` : ''}`

  return (
    <div className="flex min-h-11 items-center justify-between gap-2 px-1">
      <p className="tabular min-w-0 text-[13px] text-muted" role="status">
        {text}
      </p>
      {notConnected ? (
        <Link to="/settings" className={`${action} inline-flex items-center`}>
          Settings
        </Link>
      ) : (
        !syncing && (
          <button className={action} onClick={() => void refreshHealth()}>
            {note && !note.ok ? 'Retry' : 'Refresh'}
          </button>
        )
      )}
    </div>
  )
}
