import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { PageHeader } from '../../components/PageHeader'
import { btn, card } from '../../components/ui'
import { db } from '../../db/db'
import { LIMITS } from '../../domain/config'
import { formatDate } from '../workout/format'
import { restoreRoutine, restoreSession } from '../workout/ops'

interface Item {
  id: string
  kind: 'workout' | 'routine'
  title: string
  detail: string
  deletedAt: string
  daysLeft: number
}

const DAY = 86_400_000

function useDeleted(): Item[] | undefined {
  return useLiveQuery(async () => {
    const now = Date.now()
    const cutoff = now - LIMITS.softDeleteRetentionDays * DAY
    const daysLeft = (d: string) => Math.max(0, Math.ceil(LIMITS.softDeleteRetentionDays - (now - Date.parse(d)) / DAY))
    const recent = (d: string | null) => d !== null && Date.parse(d) > cutoff
    const routines = await db.routine.toArray()
    const names = new Map(routines.map((r) => [r.id, r.name]))
    const items: Item[] = [
      ...(await db.workout_session.toArray())
        .filter((s) => recent(s.deleted_at) && s.finished_at !== null)
        .map((s) => ({
          id: s.id,
          kind: 'workout' as const,
          title: (s.routine_id && names.get(s.routine_id)) || 'Workout',
          detail: formatDate(new Date(s.started_at)),
          deletedAt: s.deleted_at!,
          daysLeft: daysLeft(s.deleted_at!),
        })),
      ...routines
        .filter((r) => recent(r.deleted_at))
        .map((r) => ({
          id: r.id,
          kind: 'routine' as const,
          title: r.name,
          detail: 'Routine',
          deletedAt: r.deleted_at!,
          daysLeft: daysLeft(r.deleted_at!),
        })),
    ]
    return items.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt))
  })
}

export function RecentlyDeletedScreen() {
  const items = useDeleted()
  const [note, setNote] = useState<string | null>(null)

  const restore = async (item: Item) => {
    if (item.kind === 'workout') {
      await restoreSession(item.id)
      setNote(`Restored “${item.title}” to history.`)
    } else {
      const { archived } = await restoreRoutine(item.id)
      setNote(archived ? `Restored “${item.title}” as archived: you already have ${LIMITS.maxActiveRoutines} routines.` : `Restored “${item.title}”.`)
    }
  }

  return (
    <div className="flex flex-col gap-[18px]">
      <PageHeader title="Recently deleted" backTo="/settings" />
      <p className="text-sm text-muted">
        Deleted workouts and routines stay here for {LIMITS.softDeleteRetentionDays} days, then they’re removed for good.
      </p>
      {note && <p className="text-sm text-fg" role="status">{note}</p>}
      {items?.length === 0 && <p className={`${card} text-muted`}>Nothing deleted in the last {LIMITS.softDeleteRetentionDays} days.</p>}
      {items?.map((item) => {
        const { daysLeft } = item
        return (
          <div key={item.id} className={`${card} flex items-center gap-3`}>
            <div className="flex-1">
              <div className="text-[17px] font-semibold">{item.title}</div>
              <div className="text-sm text-muted">
                {item.detail} · {daysLeft} day{daysLeft === 1 ? '' : 's'} left
              </div>
            </div>
            <button className={btn.secondary} onClick={() => void restore(item)}>
              Restore
            </button>
          </div>
        )
      })}
    </div>
  )
}
