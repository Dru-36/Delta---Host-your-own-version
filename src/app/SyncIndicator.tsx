import { usePendingChanges, useRejectedChanges } from '../db/queries'
import { useSyncState } from '../sync'

export function SyncIndicator({ compact = false }: { compact?: boolean }) {
  const state = useSyncState()
  const pending = usePendingChanges()
  const rejected = useRejectedChanges().length

  let label: string
  let dot: string
  if (state === 'local') {
    label = 'Local only'
    dot = 'bg-muted'
  } else if (state === 'syncing') {
    label = 'Syncing'
    dot = 'bg-warn animate-pulse'
  } else if (rejected > 0) {
    label = `${rejected} not synced`
    dot = 'bg-danger'
  } else if (pending > 0) {
    label = `${pending} waiting`
    dot = state === 'error' ? 'bg-danger' : 'bg-warn'
  } else {
    label = 'Synced'
    dot = 'bg-accent'
  }
  return (
    <span className="flex items-center gap-1.5 text-xs whitespace-nowrap text-muted" role="status" aria-label={label}>
      <span className={`size-1.5 rounded-full ${dot}`} />
      {compact ? <span className="sr-only">{label}</span> : label}
    </span>
  )
}
