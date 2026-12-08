import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useNavigate, useParams } from 'react-router'
import { PageHeader } from '../../components/PageHeader'
import { WatchIcon } from '../../components/icons'
import { showToast } from '../../components/toast'
import { btn, well } from '../../components/ui'
import { db } from '../../db/db'
import { repo } from '../../db/repo'
import type { FitbitWorkout } from '../../db/types'
import { addDays } from '../../domain/dates'
import { FITBIT_WORKOUT, matchWorkouts } from '../../domain/health/fitbitWorkouts'
import { formatDate } from './format'
import { countsTowardStreak, num, startClock, workoutMinutes, zoneMinutes } from './fitbitFormat'
import { ZONES, ZoneBar } from './ZoneBar'

/** The Delta session a Fitbit workout was matched to (by time), with its routine's name. */
async function matchedSession(w: FitbitWorkout) {
  // started_at is a UTC ISO string, so a date range is a string range.
  const near = (await db.workout_session.where('started_at').between(addDays(w.date, -1), addDays(w.date, 2)).toArray()).filter(
    (s) => s.deleted_at === null && s.finished_at !== null,
  )
  const sid = matchWorkouts([w], near).get(w.id)
  const session = near.find((s) => s.id === sid)
  if (!session) return null
  const routine = session.routine_id ? await db.routine.get(session.routine_id) : undefined
  return { id: session.id, title: routine?.name ?? 'Workout' }
}

/** A workout Fitbit recorded: its totals and heart-rate zones. It lives in Fitbit, so the only action is Hide. */
export function FitbitWorkoutScreen() {
  const { id } = useParams()
  const navigate = useNavigate()
  const found = useLiveQuery(async () => {
    const w = id ? await db.fitbit_workout.get(id) : undefined
    if (!w || w.deleted_at) return null
    return { w, session: await matchedSession(w) }
  }, [id])

  if (found === undefined) return null
  if (found === null || found.w.hidden) {
    return (
      <div className="flex flex-col gap-[18px]">
        <PageHeader title="Workout" backTo="/workout/history" />
        <p className="rounded-2xl bg-surface-2 px-4 py-3.5 text-[17px]">This Fitbit workout isn’t in Delta’s history. Fitbit may not have sent it yet, or you hid it.</p>
      </div>
    )
  }
  const { w, session } = found
  const zoneMin = zoneMinutes(w)
  const hasZones = [w.zone_light_min, w.zone_moderate_min, w.zone_vigorous_min, w.zone_peak_min].some((m) => m != null)
  const dayText = formatDate(new Date(`${w.date}T12:00:00`), { long: true })

  const stat = (label: string, value: string, unit: string | null, sub?: string) => (
    <div className={`${well} !p-4`}>
      <span className="eyebrow block truncate whitespace-nowrap">{label}</span>
      <span className="figure mt-1 block text-[32px] leading-tight">
        {value}
        {unit && value !== '–' && <span className="font-sans text-[13px] text-muted"> {unit}</span>}
      </span>
      {sub && <span className="block text-[13px] text-muted">{sub}</span>}
    </div>
  )

  return (
    <div className="flex flex-col gap-[18px]">
      <PageHeader title={w.name} subtitle={`${dayText} · ${startClock(w)}`} backTo="/workout/history" />
      <p className="-mt-2 flex items-center gap-2 text-[13px] text-beat">
        <WatchIcon className="shrink-0" />
        {session ? (
          <span>
            Recorded by your Fitbit ·{' '}
            <Link to={`/workout/history/${session.id}`} className="font-medium text-fg underline underline-offset-2">
              Part of your {session.title} workout
            </Link>
          </span>
        ) : (
          <span>
            Recorded by your Fitbit · {countsTowardStreak(w) ? 'counts toward your streak' : `doesn’t count toward your streak (under ${FITBIT_WORKOUT.streakMinutes} min)`}
          </span>
        )}
      </p>

      <section aria-label="Totals" className="tabular grid grid-cols-2 gap-3.5">
        {stat('Duration', num(workoutMinutes(w)), 'min')}
        {stat('Avg heart rate', num(w.avg_hr), 'bpm')}
        {stat('Calories', num(w.kcal), 'kcal')}
        {stat('Steps', num(w.steps), null, w.distance_m != null ? `About ${(w.distance_m / 1000).toFixed(1)} km` : undefined)}
      </section>

      <section aria-label="Heart-rate zones" className="rounded-2xl bg-surface-2 p-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="eyebrow">Heart-rate zones</h2>
          {zoneMin != null && <span className="tabular text-[13px] text-muted">{zoneMin} zone minutes</span>}
        </div>
        {hasZones ? (
          <>
            <div className="mt-3">
              <ZoneBar w={w} height={10} />
            </div>
            <div className="tabular mt-2.5 grid grid-cols-4 text-[13px] text-muted">
              {ZONES.map((z) => (
                <span key={z.key}>
                  {z.label}
                  <b className="figure block text-[22px] font-normal text-fg">{w[z.key] == null ? '–' : `${Math.round(w[z.key]!)}m`}</b>
                </span>
              ))}
            </div>
          </>
        ) : (
          <p className="mt-2 text-[15px] text-muted">–</p>
        )}
      </section>

      <p className="text-[13px] leading-normal text-muted">
        {session ? 'This workout also lives in Fitbit' : 'This workout lives in Fitbit'}, so you can’t edit or delete it here; Hide removes it from Delta’s history and streak.
      </p>
      <button
        className={`${btn.ghost} -mt-2 -ml-3 self-start`}
        onClick={async () => {
          await repo.update('fitbit_workout', w.id, { hidden: true })
          navigate('/workout/history', { replace: true })
          showToast('Workout hidden', () => repo.update('fitbit_workout', w.id, { hidden: false }))
        }}
      >
        Hide from Delta
      </button>
    </div>
  )
}
