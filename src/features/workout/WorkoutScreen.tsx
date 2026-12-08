import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ActionList, Sheet } from '../../components/Sheet'
import { ChevronRight, MoreIcon, PlusIcon } from '../../components/icons'
import { showToast } from '../../components/toast'
import { btn, card } from '../../components/ui'
import { useActiveSession } from '../../db/queries'
import type { Routine } from '../../db/types'
import { LIMITS } from '../../domain/config'
import { toLocalDate } from '../../domain/dates'
import { rememberLogDate } from './logDate'
import { createRoutine, deleteRoutine, duplicateRoutine, LimitError, moveRoutine, restoreRoutine, setRoutineArchived, startSession } from './ops'
import { useRoutineExerciseCounts, useRoutines } from './queries'

/** The main start: a surface button with a cobalt plus. */
const START = 'press h-14 rounded-xl border border-line bg-surface text-[15px] font-bold tracking-[0.04em] uppercase text-fg'
const TILE = 'flex h-[76px] items-center justify-between gap-2 rounded-2xl border border-line bg-surface pr-3 pl-4'

export function useStartWorkout() {
  const navigate = useNavigate()
  return async (routineId: string | null, onDate?: string) => {
    const session = await startSession(routineId)
    const fresh = Date.now() - Date.parse(session.created_at) < 5_000
    if (onDate && onDate < toLocalDate() && fresh) rememberLogDate(session.id, onDate)
    navigate('/workout/session')
  }
}

export function RoutineCard({ routine, count, onMenu }: { routine: Routine; count: number; onMenu?: () => void }) {
  const start = useStartWorkout()
  return (
    <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface py-3.5 pr-2.5 pl-[18px]">
      <Link to={`/workout/routines/${routine.id}`} className="min-h-11 min-w-0 flex-1">
        <span className="line-clamp-2 block text-[17px] leading-snug font-semibold text-balance">{routine.name}</span>
        <span className="block truncate text-[13px] text-muted">
          {count} exercise{count === 1 ? '' : 's'}
        </span>
      </Link>
      <button
        className={`press hit h-11 shrink-0 rounded-xl bg-accent px-[18px] text-[13px] font-extrabold tracking-[0.08em] text-accent-fg uppercase disabled:opacity-40`}
        onClick={() => void start(routine.id)}
        disabled={routine.archived}
      >
        Start
      </button>
      {onMenu && (
        <button className="press grid size-11 shrink-0 place-items-center rounded-xl text-muted" aria-label={`Options for ${routine.name}`} onClick={onMenu}>
          <MoreIcon />
        </button>
      )}
    </div>
  )
}

export function WorkoutScreen() {
  const active = useActiveSession()
  const routines = useRoutines()
  const counts = useRoutineExerciseCounts()
  const navigate = useNavigate()
  const start = useStartWorkout()
  const [menu, setMenu] = useState<Routine | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showArchived, setShowArchived] = useState(false)

  const current = routines?.filter((r) => !r.archived) ?? []
  const archived = routines?.filter((r) => r.archived) ?? []
  const full = current.length >= LIMITS.maxActiveRoutines

  // Creating buttons stay disabled while their write runs, so a double tap makes one routine.
  const [busy, setBusy] = useState(false)
  const guard = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    try {
      setError(null)
      await fn()
    } catch (e) {
      if (e instanceof LimitError) setError(e.message)
      else throw e
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-[18px]">
      <h1 className="display pt-1">Workout</h1>

      {active ? (
        <Link to="/workout/session" className={`${btn.primary} grid h-14 place-items-center`}>
          Resume workout
        </Link>
      ) : (
        <button className={`${START} flex items-center justify-center gap-2.5`} onClick={() => void start(null)}>
          <PlusIcon className="size-[18px] text-accent" />
          Start without a routine
        </button>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Link to="/workout/history" className={`${TILE} press`}>
          <span className="min-w-0">
            <span className="block text-[17px] font-semibold">History</span>
            <span className="block text-[13px] leading-snug text-muted">Every workout</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-muted" />
        </Link>
        <Link to="/workout/exercises" className={`${TILE} press`}>
          <span className="min-w-0">
            <span className="block text-[17px] font-semibold">Exercises</span>
            <span className="block text-[13px] leading-snug text-muted">Lifts and records</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-muted" />
        </Link>
      </div>

      <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h2 className="serif text-[24px]">
          Routines <span className="tabular eyebrow ml-1 align-middle">{current.length}/{LIMITS.maxActiveRoutines}</span>
        </h2>
        <button
          className={btn.ghost}
          disabled={full || busy}
          onClick={() => guard(async () => navigate(`/workout/routines/${(await createRoutine('New routine')).id}`))}
        >
          + New routine
        </button>
      </div>
      {full && <p className="text-[13px] text-muted">You’ve reached {LIMITS.maxActiveRoutines} routines. Archive one to add another.</p>}
      {error && <p className="text-[13px] text-danger">{error}</p>}

      {routines && current.length === 0 && (
        <p className={`${card} text-muted`}>No routines yet. Build one, or start without a routine.</p>
      )}
      {current.length > 0 && (
        <div className="flex flex-col gap-3">
          {current.map((r) => (
            <RoutineCard key={r.id} routine={r} count={counts.get(r.id) ?? 0} onMenu={() => setMenu(r)} />
          ))}
        </div>
      )}
      </section>

      {archived.length > 0 && (
        <button className={`${btn.ghost} self-start`} onClick={() => setShowArchived(!showArchived)}>
          {showArchived ? 'Hide' : 'Show'} archived ({archived.length})
        </button>
      )}
      {showArchived &&
        archived.map((r) => (
          <div key={r.id} className={`${card} flex items-center justify-between opacity-70`}>
            <span>{r.name}</span>
            <button className={btn.ghost} onClick={() => guard(() => setRoutineArchived(r.id, false))}>
              Restore
            </button>
          </div>
        ))}

      <Sheet open={!!menu} onClose={() => setMenu(null)} title={menu?.name}>
        {menu && (
          <ActionList
            actions={[
              { label: 'Edit', onClick: () => navigate(`/workout/routines/${menu.id}`) },
              {
                label: 'Duplicate',
                disabled: full || busy,
                onClick: () => guard(async () => {
                  await duplicateRoutine(menu.id)
                  setMenu(null)
                }),
              },
              { label: 'Move up', onClick: async () => { await moveRoutine(menu.id, -1); setMenu(null) } },
              { label: 'Move down', onClick: async () => { await moveRoutine(menu.id, 1); setMenu(null) } },
              { label: 'Archive', onClick: async () => { await setRoutineArchived(menu.id, true); setMenu(null) } },
              {
                label: 'Delete',
                danger: true,
                onClick: async () => {
                  await deleteRoutine(menu.id)
                  setMenu(null)
                  showToast(`Deleted “${menu.name}”`, () => restoreRoutine(menu.id))
                },
              },
            ]}
          />
        )}
      </Sheet>
    </div>
  )
}
