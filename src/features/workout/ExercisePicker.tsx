import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Sheet } from '../../components/Sheet'
import { CheckIcon } from '../../components/icons'
import { btn, chip } from '../../components/ui'
import type { Exercise } from '../../db/types'
import { capitalise } from './format'
import { useExercises, usePopularExerciseIds, useRecentExerciseIds } from './queries'

export const MUSCLES = [
  'chest', 'shoulders', 'triceps', 'biceps', 'lats', 'middle back', 'lower back', 'traps',
  'quadriceps', 'hamstrings', 'glutes', 'calves', 'abdominals', 'forearms', 'abductors', 'adductors',
]

/** Every search word must appear in the name, equipment or muscle. */
export function matches(e: Exercise, query: string) {
  const hay = `${e.name} ${e.equipment ?? ''} ${e.primary_muscle}`.toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w))
}

export function useFilteredExercises(query: string, muscle: string | null, includeArchived = false) {
  const all = useExercises()
  const popular = usePopularExerciseIds()
  return useMemo(() => {
    const hits = (all ?? []).filter(
      (e) => (includeArchived || !e.archived) && (!muscle || e.primary_muscle === muscle) && matches(e, query),
    )
    // Common exercises and your own first, then the long tail; alphabetical within each.
    const rank = (e: Exercise) => (popular.has(e.id) || e.is_custom ? 0 : 1)
    return hits.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
  }, [all, popular, query, muscle, includeArchived])
}

interface Props {
  open: boolean
  title: string
  /** multi: tick several then Add. single: the first tap picks. */
  mode: 'multi' | 'single'
  onClose: () => void
  onPick: (ids: string[]) => void
}

export function ExercisePicker({ open, title, mode, onClose, onPick }: Props) {
  const [query, setQuery] = useState('')
  const [muscle, setMuscle] = useState<string | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const results = useFilteredExercises(query, muscle)
  const recentIds = useRecentExerciseIds()
  const all = useExercises()

  const recent = useMemo(() => {
    if (query || muscle || !all) return []
    const byId = new Map(all.map((e) => [e.id, e]))
    return recentIds.map((id) => byId.get(id)).filter((e): e is Exercise => !!e && !e.archived)
  }, [query, muscle, all, recentIds])

  const close = () => {
    setQuery('')
    setMuscle(null)
    setPicked([])
    onClose()
  }
  const tap = (id: string) => {
    if (mode === 'single') {
      onPick([id])
      close()
      return
    }
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  }
  const confirm = () => {
    onPick(picked)
    close()
  }

  const row = (e: Exercise) => {
    const on = picked.includes(e.id)
    return (
      <button
        key={e.id}
        onClick={() => tap(e.id)}
        aria-pressed={mode === 'multi' ? on : undefined}
        className={`press mx-3 flex min-h-[58px] w-[calc(100%-1.5rem)] items-center gap-3.5 rounded-xl px-2.5 text-left ${on ? 'bg-accent/10' : ''}`}
      >
        {mode === 'multi' && (
          <span className={`grid size-7 shrink-0 place-items-center rounded-lg ${on ? 'bg-accent text-accent-fg' : 'border border-line bg-surface-2'}`}>
            {on && <CheckIcon className="size-3.5" />}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-semibold">{e.name}</span>
          <span className="block text-[13px] text-muted">
            {capitalise(e.primary_muscle)}
            {e.equipment ? ` · ${e.equipment}` : ''}
          </span>
        </span>
      </button>
    )
  }

  return (
    <Sheet open={open} onClose={close} title={title}>
      <div className="sticky top-0 z-10 bg-surface px-5 pt-1 pb-2">
        <input
          className="min-h-12 w-full rounded-xl border border-line bg-surface px-4 text-[17px] text-fg placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/40"
          placeholder="Search exercises"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search exercises"
        />
        <div className="-mx-5 mt-2 flex gap-2 overflow-x-auto px-5 py-2">
          {MUSCLES.map((m) => (
            <button key={m} className={chip(muscle === m)} onClick={() => setMuscle(muscle === m ? null : m)}>
              {capitalise(m)}
            </button>
          ))}
        </div>
      </div>
      {recent.length > 0 && (
        <>
          <h3 className="eyebrow px-5 pt-3 pb-1">Recent</h3>
          {recent.map(row)}
          <h3 className="eyebrow px-5 pt-4 pb-1">All exercises</h3>
        </>
      )}
      {results.slice(0, 200).map(row)}
      {results.length > 200 && <p className="px-5 py-3 text-[15px] text-muted">Keep typing to narrow {results.length} results.</p>}
      {results.length === 0 && (
        <div className="px-5 py-6 text-center text-muted">
          <p>No exercise matches “{query}”.</p>
          <Link to={`/workout/exercises/new?name=${encodeURIComponent(query)}`} className={`${btn.ghost} mt-2 inline-grid place-items-center`}>
            Create “{query}”
          </Link>
        </div>
      )}
      {mode === 'multi' && (
        <div className="sticky bottom-0 bg-surface px-5 pt-2 pb-4">
          <button className={`${btn.primary} h-14 w-full`} disabled={picked.length === 0} onClick={confirm}>
            {picked.length ? `Add ${picked.length} exercise${picked.length > 1 ? 's' : ''}` : 'Select exercises'}
          </button>
        </div>
      )}
    </Sheet>
  )
}
