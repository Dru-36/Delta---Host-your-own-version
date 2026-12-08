import { Link, useNavigate, useParams } from 'react-router'
import { PageHeader } from '../../components/PageHeader'
import { TrophyIcon, WatchIcon } from '../../components/icons'
import { Bone, useShowSkeleton } from '../../components/Skeleton'
import { StatStrip } from '../../components/StatStrip'
import { showToast } from '../../components/toast'
import { btn, well } from '../../components/ui'
import type { WorkoutSession } from '../../db/types'
import { addDays, toLocalDate } from '../../domain/dates'
import { matchWorkouts } from '../../domain/health/fitbitWorkouts'
import { effortLabel } from '../../domain/workout/effort'
import { PR_LABEL } from '../../domain/workout/prs'
import { exerciseSeries } from '../../domain/workout/series'
import { musclesWorked } from '../../domain/workout/summary'
import { setVolume } from '../../domain/workout/volume'
import { useFitbitWorkouts } from '../health/queries'
import { num, zoneMinutes } from './fitbitFormat'
import { ZONES, ZoneBar } from './ZoneBar'
import { formatDate, formatDuration, formatDurationLong, formatSet, formatVolume, setBadge } from './format'
import { MusclesWorked } from './MusclesWorked'
import { deleteSession, restoreSession } from './ops'
import { useSession } from './queries'

// Header and stats take null while loading and show bones in the same places.
function Header({ title, when }: { title: string | null; when: string | null }) {
  return <PageHeader title={title ?? <Bone className="w-36" />} subtitle={when ?? <Bone className="w-48" />} backTo="/workout/history" />
}

function Stats({ duration, volume, sets }: { duration: string | null; volume: string | null; sets: number | null }) {
  return (
    <StatStrip
      stats={[
        { value: duration, label: 'Duration' },
        { value: volume, label: 'Volume' },
        { value: sets, label: 'Sets' },
      ]}
    />
  )
}

/** What the Fitbit recorded during this session, when a visible Fitbit workout matches it by time. */
function FromFitbit({ session }: { session: WorkoutSession }) {
  const day = toLocalDate(new Date(session.started_at))
  const workouts = useFitbitWorkouts(addDays(day, -1))
  const w = workouts?.filter((x) => x.date <= addDays(day, 1)).find((x) => matchWorkouts([x], [session]).has(x.id))
  if (!w) return null
  const zoneMin = zoneMinutes(w)
  const stat = (label: string, value: string) => (
    <span>
      <span className="eyebrow block">{label}</span>
      <span className="figure mt-1 block text-[24px] whitespace-nowrap">{value}</span>
    </span>
  )
  return (
    <section aria-label="From your Fitbit" className="rounded-2xl bg-surface-2 px-4 py-3.5">
      <h2 className="eyebrow flex items-center gap-2">
        <WatchIcon className="shrink-0" /> From your Fitbit
      </h2>
      <div className="mt-3 grid grid-cols-3">
        {stat('Avg HR', num(w.avg_hr))}
        {stat('Calories', num(w.kcal))}
        {stat('Zone min', zoneMin == null ? '–' : String(zoneMin))}
      </div>
      {[w.zone_light_min, w.zone_moderate_min, w.zone_vigorous_min, w.zone_peak_min].some((m) => m != null) && (
        <>
          <div className="mt-3.5"><ZoneBar w={w} height={10} /></div>
          <p className="tabular mt-2 text-[13px] text-muted">
            {ZONES.map((z) => `${z.label} ${w[z.key] == null ? '–' : `${Math.round(w[z.key]!)}m`}`).join(' · ')}
          </p>
        </>
      )}
      <p className="mt-2.5 text-[13px] text-muted">Matched to this workout by time.</p>
    </section>
  )
}

export function SessionDetailScreen() {
  const { id } = useParams()
  const detail = useSession(id)
  const navigate = useNavigate()
  const loading = useShowSkeleton(detail === undefined)

  if (detail === undefined) {
    if (!loading) return null
    return (
      <div className="flex flex-col gap-[18px]" aria-busy="true" aria-label="Loading workout">
        <Header title={null} when={null} />
        <Stats duration={null} volume={null} sets={null} />
      </div>
    )
  }
  if (detail === null) return <p className="pt-10 text-center text-muted">Workout not found.</p>
  const { session, routine, items, prs } = detail
  // One row per set that broke records, naming each kind it broke; the count is per kind, as in History.
  const prRows = items.flatMap((it) =>
    it.sets.flatMap((s) => {
      const kinds = prs.get(s.id) ?? []
      return kinds.length ? [{ key: s.id, name: it.exercise?.name ?? '', labels: kinds.map((k) => PR_LABEL[k]).join(' · '), set: formatSet(s, it.exercise?.tracking_type ?? 'weight_reps') }] : []
    }),
  )
  const prCount = items.reduce((n, it) => n + it.sets.reduce((m, s) => m + (prs.get(s.id)?.length ?? 0), 0), 0)
  const durationMs = session.finished_at ? Date.parse(session.finished_at) - Date.parse(session.started_at) : 0
  const volume = items.reduce(
    (sum, it) => sum + it.sets.reduce((v, s) => v + setVolume(s, it.exercise?.tracking_type ?? 'weight_reps'), 0),
    0,
  )
  const sets = items.reduce((n, it) => n + it.sets.length, 0)

  return (
    <div className="flex flex-col gap-[18px]">
      <Header
        title={routine?.name ?? 'Workout'}
        when={formatDate(new Date(session.started_at), { long: true, time: true })}
      />
      <Stats duration={formatDurationLong(durationMs)} volume={formatVolume(volume)} sets={sets} />
      {session.finished_at && <FromFitbit session={session} />}

      {prCount > 0 && (
        <section className="rounded-2xl bg-pr-fill px-4 py-3.5 text-pr-fg">
          <p className="eyebrow !text-pr-fg">New record{prCount > 1 ? 's' : ''}</p>
          <h2 className="serif mb-1 flex items-center gap-1.5 text-[26px]"><TrophyIcon /> {prCount} personal record{prCount > 1 ? 's' : ''}</h2>
          {prRows.map((p) => (
            <p key={p.key} className="py-0.5 text-[15px]">
              {p.name} <span className="tabular whitespace-nowrap">{p.set}</span>
              <span className="block text-[13px] opacity-70">{p.labels}</span>
            </p>
          ))}
        </section>
      )}

      {session.note && <p className={`${well} text-[15px]`}>{session.note}</p>}

      {items.map((it) => {
        const tracking = it.exercise?.tracking_type ?? 'weight_reps'
        const pace = tracking === 'cardio' ? exerciseSeries([{ date: '', sets: it.sets }], 'cardio')[0]?.paceMinPerKm : null
        let working = 0
        return (
          <section key={it.se.id} className="mt-1 flex flex-col">
            <Link to={`/workout/exercises/${it.se.exercise_id}`} className="flex min-h-11 items-center text-[17px] font-semibold">
              {it.exercise?.name}
            </Link>
            {pace ? <p className="tabular text-[15px] text-muted">Pace {formatDuration(pace * 60)} /km</p> : null}
            {it.se.note && <p className="text-[15px] text-muted">{it.se.note}</p>}
            {it.sets.map((s) => {
              if (s.set_type !== 'warmup') working++
              return (
                <div key={s.id} className="tabular flex min-h-9 items-center gap-3 border-b border-line last:border-0">
                  <span className={`figure w-6 text-center text-base ${s.set_type === 'normal' ? 'text-muted' : 'text-warn'}`}>{setBadge(s.set_type, working)}</span>
                  <span className="text-[15px]">{formatSet(s, tracking)}</span>
                  {s.rir != null && <span className="text-[13px] text-muted">{effortLabel(s.rir)}</span>}
                  {prs.get(s.id) && <span className="ml-auto inline-flex items-center gap-1 text-[13px] font-semibold text-pr"><TrophyIcon /> {PR_LABEL[prs.get(s.id)![0]!]}</span>}
                </div>
              )
            })}
          </section>
        )
      })}

      <MusclesWorked muscles={musclesWorked(items.map((it) => ({ exercise_id: it.se.exercise_id, exercise: it.exercise, sets: it.sets })))} />

      {session.finished_at && (
        <Link to={`/workout/history/${session.id}/summary`} className={`${btn.secondary} grid place-items-center`}>
          View summary
        </Link>
      )}
      <div className="flex justify-center gap-2">
        <Link to={`/workout/history/${session.id}/edit`} aria-label="Edit workout" className={`${btn.ghost} grid place-items-center`}>
          Edit
        </Link>
        {/* No confirm: it's a soft delete, undone from the toast or later from Recently deleted. */}
        <button
          aria-label="Delete workout"
          className={`${btn.ghost} !text-danger`}
          onClick={async () => {
            await deleteSession(session.id)
            navigate('/workout/history', { replace: true })
            showToast('Workout deleted', () => restoreSession(session.id))
          }}
        >
          Delete
        </button>
      </div>
    </div>
  )
}
