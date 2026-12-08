import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ChevronRight } from '../../components/icons'
import { showToast } from '../../components/toast'
import { btn, card } from '../../components/ui'
import { useActiveSession } from '../../db/queries'
import type { Routine } from '../../db/types'
import { STREAK } from '../../domain/config'
import { toLocalDate } from '../../domain/dates'
import type { FitbitWorkout } from '../../db/types'
import { ActivityCard } from '../health/ActivityCard'
import { EnergyCard } from '../health/EnergyCard'
import { splitFitbit } from '../health/energyView'
import { FitbitRow } from '../health/FitbitRow'
import { useFitbitWorkouts } from '../health/queries'
import { TodayHealth } from '../health/TodayHealth'
import { refreshHealth } from '../health/sync'
import { useHealthSyncing } from '../health/useHealth'
import { BodyError, setRestDay } from '../body/ops'
import { WeighIn } from '../body/TodayBody'
import { formatDurationLong, formatVolume } from '../workout/format'
import { useRoutineExerciseCounts, useRoutines, useSessionHistory, type SessionSummary } from '../workout/queries'
import { useStartWorkout } from '../workout/WorkoutScreen'
import { mondayOf, weekOf } from './rhythm'
import { TodayTopBar } from './TodayTopBar'
import { PULL_THRESHOLD, usePullToRefresh } from './usePullToRefresh'
import { useStreak } from './useStreak'
import { WeekStrip } from './WeekStrip'

function WorkoutChoices({ routines, counts, onDate }: { routines: Routine[]; counts: Map<string, number>; onDate?: string }) {
  const start = useStartWorkout()
  return (
    <>
      {routines.map((r) => {
        const n = counts.get(r.id) ?? 0
        return (
          <article key={r.id} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[18px] font-semibold">{r.name}</p>
              <p className="text-[13px] text-muted">{n} exercise{n === 1 ? '' : 's'}</p>
            </div>
            <button className={`${btn.primary} min-h-11 shrink-0 px-6 text-[16px]`} onClick={() => void start(r.id, onDate)}>
              Start
            </button>
          </article>
        )
      })}
      <div className="flex flex-col gap-2 py-3">
        {routines.length === 0 && (
          <Link to="/workout" className={`${btn.primary} grid w-full place-items-center`}>
            Make a routine
          </Link>
        )}
        <button className={`${btn.secondary} w-full`} onClick={() => void start(null, onDate)}>
          Start without a routine
        </button>
      </div>
    </>
  )
}

async function markRest(date: string, on: boolean) {
  try {
    await setRestDay(date, on)
    if (!on) showToast('Rest day removed', () => setRestDay(date, true))
  } catch (e) {
    if (e instanceof BodyError) showToast(e.message)
    else throw e
  }
}

function RestDay({ date, rested, trained }: { date: string; rested: Set<string>; trained: Set<string> }) {
  const isToday = date === toLocalDate()
  if (rested.has(date)) {
    return (
      <div className="flex items-center gap-3 py-1">
        <p className="min-w-0 flex-1 text-[17px] font-semibold">{isToday ? 'Resting today' : 'Rest day'}</p>
        <button className={`${btn.ghost} shrink-0`} onClick={() => void markRest(date, false)}>
          Undo
        </button>
      </div>
    )
  }
  const used = weekOf(mondayOf(date)).filter((d) => rested.has(d) && !trained.has(d)).length
  if (used >= STREAK.restPerWeek) return <p className="py-3 text-[15px] text-muted">{used} rest days used this week</p>
  return (
    <div className="py-3">
      <button className={`${btn.secondary} w-full`} onClick={() => void markRest(date, true)}>
        {isToday ? 'Rest today' : 'Mark as rest day'}
      </button>
    </div>
  )
}

/**
 * The workout's name (up to two lines) over "Done · 52 min · 6,840 kg · 2 records · 124 bpm avg" (the heart
 * rate when Fitbit recorded it too), linking to the session. "Done" leads the second line so a long name can
 * never push it out of view.
 */
function DoneRow({ s, bpm }: { s: SessionSummary; bpm?: number }) {
  return (
    <Link to={`/workout/history/${s.session.id}`} className="press flex items-center gap-3 py-3">
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 block text-[17px] leading-snug font-semibold text-balance">{s.title}</span>
        <span className="tabular mt-0.5 block text-[13px] text-muted">
          <span className="font-semibold text-beat">Done</span> · {formatDurationLong(s.durationMs)} · {formatVolume(s.volume)} ·{' '}
          {s.prs > 0 ? <span className="font-semibold text-pr">{s.prs} record{s.prs === 1 ? '' : 's'}</span> : `${s.sets} set${s.sets === 1 ? '' : 's'}`}
          {bpm != null && ` · ${bpm} bpm avg`}
        </span>
      </span>
      <ChevronRight className="shrink-0 text-muted" />
    </Link>
  )
}

/** Under the week: what was done that day, then what can be (a routine, a rest day) or the workout in progress. */
function DayContent({
  date,
  routines,
  counts,
  done,
  fitbit,
  bpm,
  streak,
  trained,
}: {
  date: string
  routines: Routine[]
  counts: Map<string, number>
  done: SessionSummary[]
  fitbit: FitbitWorkout[]
  bpm: Map<string, number>
  streak: ReturnType<typeof useStreak>
  trained: Set<string>
}) {
  const active = useActiveSession()
  const today = toLocalDate()
  if (date > today) return <p className="py-3 text-[15px] text-muted">That day has not happened yet.</p>
  const running = date === today && !!active
  return (
    <>
      {done.map((s) => (
        <DoneRow key={s.session.id} s={s} bpm={bpm.get(s.session.id)} />
      ))}
      {fitbit.map((w) => (
        <FitbitRow key={w.id} w={w} />
      ))}
      {running ? (
        <div className="py-3">
          <Link to="/workout/session" className={`${btn.primary} grid place-items-center`}>
            Resume workout
          </Link>
        </div>
      ) : (
        <>
          {done.length === 0 && <WorkoutChoices routines={routines} counts={counts} onDate={date < today ? date : undefined} />}
          {streak && done.length === 0 && <RestDay date={date} rested={streak.rested} trained={trained} />}
        </>
      )}
    </>
  )
}

function StartAnother({ date }: { date: string }) {
  const start = useStartWorkout()
  const today = toLocalDate()
  return (
    <button type="button" className={`${btn.secondary} self-center text-[15px]`} onClick={() => void start(null, date < today ? date : undefined)}>
      Start another workout
    </button>
  )
}

export function TodayScreen() {
  const today = toLocalDate()
  const [date, setDate] = useState(today)
  const active = useActiveSession()
  const history = useSessionHistory()
  const routines = useRoutines()
  const counts = useRoutineExerciseCounts()
  const current = (routines ?? []).filter((r) => !r.archived)
  const streak = useStreak()
  const trained = useMemo(() => {
    const days = new Set<string>()
    for (const s of history ?? []) days.add(toLocalDate(new Date(s.session.started_at)))
    return days
  }, [history])
  const done = (history ?? []).filter((s) => toLocalDate(new Date(s.session.started_at)) === date)
  const running = date === today && !!active
  const dayWorkouts = useFitbitWorkouts(date)
  const { extra, bpmBySession } = splitFitbit(
    (dayWorkouts ?? []).filter((w) => w.date === date),
    done.map((s) => s.session),
  )

  const root = useRef<HTMLDivElement>(null)
  const syncing = useHealthSyncing()
  const pull = usePullToRefresh(root, () => void refreshHealth())
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const indicator = syncing ? 'Updating…' : pull > PULL_THRESHOLD ? 'Release to update' : pull > 0 ? 'Pull to update' : null

  return (
    <div ref={root} className="relative flex flex-col gap-[18px]">
      {indicator && (
        <div role="status" className="pointer-events-none absolute inset-x-0 top-[52px] z-10 flex justify-center">
          <span className="tabular flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-1 text-[13px] text-muted">
            {syncing && <span aria-hidden="true" className="size-3 animate-spin rounded-full border-2 border-muted border-t-transparent motion-reduce:animate-none" />}
            {indicator}
          </span>
        </div>
      )}
      <TodayTopBar date={date} onDate={setDate} streak={streak} />
      <div
        className="flex flex-col gap-[18px]"
        style={reduced || pull === 0 ? undefined : { transform: `translateY(${Math.round(pull * 0.35)}px)` }}
      >
        <TodayHealth date={date} />
        <ActivityCard date={date} />
        <section aria-label="Training" className="flex flex-col gap-2">
          <h2 className="serif text-[22px] leading-none font-medium">My Day</h2>
          <div className={`${card} pt-3.5 pb-1.5`}>
            <WeekStrip date={date} trained={trained} statuses={streak?.statuses ?? new Map()} streak={streak} onPick={setDate} />
            <div className="mt-3 divide-y divide-line border-t border-line [&>:last-child:not(:first-child)]:border-t-0">
              <DayContent date={date} routines={current} counts={counts} done={done} fitbit={extra} bpm={bpmBySession} streak={streak} trained={trained} />
            </div>
          </div>
        </section>
        {done.length > 0 && !running && date <= today && <StartAnother date={date} />}
        <div className="grid grid-cols-2 gap-[18px] [&>:only-child]:col-span-2">
          <EnergyCard date={date} />
          <WeighIn key={date} date={date} />
        </div>
      </div>
    </div>
  )
}
