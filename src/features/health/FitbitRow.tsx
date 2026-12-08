import { Link } from 'react-router'
import { ChevronRight } from '../../components/icons'
import type { FitbitWorkout } from '../../db/types'
import { workoutSubline } from './energyView'

/** "Walk ⌚ Fitbit" over "38 min · 118 bpm avg · 212 kcal", linking to the workout. */
export function FitbitRow({ w }: { w: FitbitWorkout }) {
  return (
    <Link to={`/workout/fitbit/${w.id}`} className="press flex min-h-11 items-center gap-3 py-3">
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2 text-[17px] font-semibold">
          <span className="truncate">{w.name}</span>
          <span className="shrink-0 text-[13px] font-medium text-muted">· from Fitbit</span>
        </span>
        <span className="tabular block text-[13px] text-muted">{workoutSubline(w)}</span>
      </span>
      <ChevronRight className="shrink-0 text-muted" />
    </Link>
  )
}
