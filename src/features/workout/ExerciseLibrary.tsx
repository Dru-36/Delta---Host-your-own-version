import { useState } from 'react'
import { Link } from 'react-router'
import { PageHeader } from '../../components/PageHeader'
import { btn, chip } from '../../components/ui'
import { capitalise } from './format'
import { MUSCLES, useFilteredExercises } from './ExercisePicker'

const TRACKING_LABEL = { weight_reps: 'Weight & reps', bodyweight: 'Bodyweight', cardio: 'Cardio / timed' }

export function ExerciseLibrary() {
  const [query, setQuery] = useState('')
  const [muscle, setMuscle] = useState<string | null>(null)
  const [archived, setArchived] = useState(false)
  const results = useFilteredExercises(query, muscle, true).filter((e) => e.archived === archived)

  return (
    <div className="flex flex-col gap-[18px]">
      <PageHeader
        title="Exercises"
        backTo="/workout"
        trailing={
          <Link to="/workout/exercises/new" className={`${btn.ghost} grid place-items-center`}>
            + Custom
          </Link>
        }
      />
      <input className="min-h-12 w-full rounded-xl border border-line bg-surface px-4 text-[17px] text-fg placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent/40" placeholder="Search exercises" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search exercises" />
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-2">
        {MUSCLES.map((m) => (
          <button key={m} className={chip(muscle === m)} onClick={() => setMuscle(muscle === m ? null : m)}>
            {capitalise(m)}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <button className={chip(!archived)} onClick={() => setArchived(false)}>Active</button>
        <button className={chip(archived)} onClick={() => setArchived(true)}>Archived</button>
      </div>
      <ul className="flex flex-col gap-2">
        {results.slice(0, 300).map((e) => (
          <li key={e.id}>
            <Link to={`/workout/exercises/${e.id}`} className="press flex min-h-[58px] flex-col justify-center rounded-xl border border-line bg-surface px-3.5">
              <span className="text-[17px] font-semibold">
                {e.name}
                {e.is_custom && <span className="eyebrow ml-2 rounded-lg bg-surface-2 px-2 py-0.5 text-[10px]">Custom</span>}
              </span>
              <span className="text-[13px] text-muted">
                {capitalise(e.primary_muscle)}
                {e.equipment ? ` · ${capitalise(e.equipment)}` : ''} · {TRACKING_LABEL[e.tracking_type]}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {results.length > 300 && <p className="text-[15px] text-muted">Showing 300 of {results.length}. Search to narrow down.</p>}
      {results.length === 0 && <p className="py-6 text-center text-muted">No exercises found.</p>}
    </div>
  )
}
