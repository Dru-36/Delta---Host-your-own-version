import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ChevronRight, TrophyIcon } from '../../components/icons'
import { Stepper } from '../../components/PageHeader'
import { useShowSkeleton } from '../../components/Skeleton'
import { card, chip, well } from '../../components/ui'
import { db } from '../../db/db'
import { addDays, toLocalDate } from '../../domain/dates'
import { MEASUREMENT_SITES } from '../../db/types'
import { seriesChange, siteSeries } from '../../domain/body/measurements'
import { SITE_LABEL } from '../body/measurementSites'
import { useBodyProgress, useMeasurements } from '../body/queries'
import { PR_LABEL, type PrKind } from '../../domain/workout/prs'
import { exerciseSeries, mostTrainedLifts, rangeStart, weekStart, weeklyMuscleSets, weeklySessions, weeklyVolume, type LiftSession, type Range } from '../../domain/workout/series'
import { formatVolume } from '../workout/format'
import { loadPrData } from '../workout/prData'
import { HealthProgress } from './HealthProgress'
import { dayLabel } from './axis'
import { ColumnChart, MuscleCard, RankedBars, TrendChart, WeightChart } from './charts'

interface RecentPr {
  setId: string
  exerciseId: string
  exerciseName: string
  date: string
  kinds: PrKind[]
}

function useWorkoutProgress() {
  return useLiveQuery(async () => {
    const sessions = (await db.workout_session.toArray()).filter((s) => s.deleted_at === null && s.finished_at !== null)
    const dateOf = new Map(sessions.map((s) => [s.id, toLocalDate(new Date(s.started_at))]))
    const exercises = new Map((await db.exercise.toArray()).map((e) => [e.id, e]))
    const ses = (await db.session_exercise.toArray()).filter((x) => x.deleted_at === null && dateOf.has(x.session_id))
    const sets = (await db.session_set.where('session_exercise_id').anyOf(ses.map((x) => x.id)).toArray()).filter(
      (s) => s.deleted_at === null && s.completed_at !== null,
    )
    const setsBySe = new Map<string, typeof sets>()
    for (const s of sets) setsBySe.set(s.session_exercise_id, [...(setsBySe.get(s.session_exercise_id) ?? []), s])

    const muscleEntries = ses.map((se) => {
      const ex = exercises.get(se.exercise_id)
      return {
        date: dateOf.get(se.session_id)!,
        exercise: { name: ex?.name ?? 'Exercise', primary_muscle: ex?.primary_muscle ?? 'other', secondary_muscles: ex?.secondary_muscles ?? [] },
        sets: setsBySe.get(se.id) ?? [],
      }
    })

    const pr = await loadPrData()
    const recent: RecentPr[] = []
    for (const [setId, kinds] of pr.prs) {
      const s = pr.sets.get(setId)!
      const date = dateOf.get(s.session_id)
      const se = ses.find((x) => x.id === s.session_exercise_id)
      if (!date || !se) continue
      recent.push({ setId, exerciseId: se.exercise_id, exerciseName: exercises.get(se.exercise_id)?.name ?? '', date, kinds })
    }
    recent.sort((a, b) => b.date.localeCompare(a.date))

    // In start-time order, so two workouts on one day keep their order through the date-sorted series.
    const startedAt = new Map(sessions.map((s) => [s.id, s.started_at]))
    const lifts: LiftSession[] = [...ses]
      .sort((a, b) => startedAt.get(a.session_id)!.localeCompare(startedAt.get(b.session_id)!))
      .map((se) => ({
        exerciseId: se.exercise_id,
        tracking: exercises.get(se.exercise_id)?.tracking_type ?? 'weight_reps',
        date: dateOf.get(se.session_id)!,
        sets: setsBySe.get(se.id) ?? [],
      }))

    return {
      sessionDates: [...dateOf.values()],
      lifts,
      names: new Map([...exercises].map(([id, e]) => [id, e.name])),
      muscleWeeks: weeklyMuscleSets(muscleEntries),
      recentPrs: recent.slice(0, 5),
    }
  })
}

type View = 'body' | 'health' | 'training'

export default function ProgressScreen() {
  const [params, setParams] = useSearchParams()
  const v0 = params.get('view')
  const view: View = v0 === 'body' || v0 === 'health' ? v0 : 'training'
  const [range, setRange] = useState<Range>('3M')
  return (
    <div className="flex flex-col gap-[18px]">
      <h1 className="display pt-2">Progress</h1>
      <div role="tablist" aria-label="Progress" className="segment grid h-12 grid-cols-3 rounded-xl p-1">
        {(['training', 'body', 'health'] as View[]).map((v) => (
          <button key={v} role="tab" aria-selected={view === v}
            className={`press rounded-lg text-[15px] ${view === v ? 'segment-on font-semibold' : 'font-medium text-muted'}`}
            onClick={() => setParams(v === 'training' ? {} : { view: v }, { replace: true })}>
            {v === 'body' ? 'Body' : v === 'health' ? 'Health' : 'Training'}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        {(['1M', '3M', '1Y', 'ALL'] as Range[]).map((r) => (
          <button key={r} className={chip(range === r)} onClick={() => setRange(r)}>
            {r === 'ALL' ? 'All' : r}
          </button>
        ))}
      </div>
      {view === 'body' ? <BodyProgress range={range} /> : view === 'health' ? <HealthProgress range={range} /> : <TrainingProgress range={range} />}
    </div>
  )
}

const shortDate = dayLabel

function BodyProgress({ range }: { range: Range }) {
  const data = useBodyProgress()
  const measurements = useMeasurements()
  const weight = useMemo(() => {
    if (!data) return null
    const start = rangeStart(range, data.today)
    return data.series.filter((p) => !start || p.date >= start)
  }, [data, range])
  const sites = useMemo(() => {
    if (!data || !measurements) return []
    const start = rangeStart(range, data.today)
    return MEASUREMENT_SITES.map((site) => ({ site, points: siteSeries(measurements, site, start) })).filter((s) => s.points.length > 0)
  }, [data, measurements, range])

  if (!weight || !measurements) return null
  const cm = (v: number) => `${v.toFixed(1)} cm`
  const word = RANGE_WORD[range]
  // The trend's first and last day in range, so the weight change matches the chart.
  const weightChange = weight.length >= 2 ? Math.round((weight.at(-1)!.trend - weight[0]!.trend) * 10) / 10 : null
  const kgText = (v: number) => `${(Math.round(v * 10) / 10).toFixed(1)} kg`
  const signed = (n: number, unit: string) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(1)} ${unit}`
  return (
    <>
      <WeightChart
        points={weight}
        hero={weight.length >= 2 ? { value: kgText(weight.at(-1)!.trend), aside: weightChange === null ? undefined : `${signed(weightChange, 'kg')} over ${word}` } : undefined}
        action={
          <Link to="/body/weight" state={{ from: '/progress' }} className="inline-flex min-h-11 items-center px-2 text-[15px] font-semibold text-fg">
            All weigh-ins
          </Link>
        }
      />
      {measurements.length === 0 ? (
        <p className={`${card} text-muted`}>
          <Link to="/body/weight" state={{ from: '/progress' }} className="text-fg underline underline-offset-4">Add measurements</Link> on the Body screen to see them here.
        </p>
      ) : (
        <>
          {sites.map(({ site, points }) => {
            const delta = seriesChange(points)
            // Too few readings for a line: one compact row says it all.
            if (points.length < 3) {
              return (
                <p key={site} className={`${well} tabular text-[15px]`}>
                  <span className="font-semibold">{SITE_LABEL[site]}</span>{' '}
                  {points.length === 1
                    ? `${cm(points[0]!.value)} · one reading so far`
                    : `${points[0]!.value.toFixed(1)} → ${cm(points.at(-1)!.value)}${delta === null ? '' : ` · ${delta >= 0 ? '+' : '−'}${Math.abs(delta).toFixed(1)}`}`}
                </p>
              )
            }
            return (
              <TrendChart key={site} title={SITE_LABEL[site]} points={points} format={cm}
                aside={delta === null ? undefined : `${delta >= 0 ? '+' : '−'}${Math.abs(delta).toFixed(1)} cm over ${word}`} />
            )
          })}
          {sites.length === 0 && <p className={`${card} text-muted`}>No measurements in this range.</p>}
        </>
      )}
    </>
  )
}

const RANGE_WORD: Record<Range, string> = { '1M': '1M', '3M': '3M', '1Y': '1Y', ALL: 'all time' }

/** Estimated 1RM over the range for your most-trained lifts, one at a time, with the change as the headline. */
function StrengthCard({ lifts, names, range }: { lifts: LiftSession[]; names: Map<string, string>; range: Range }) {
  const start = rangeStart(range, toLocalDate())
  const top = useMemo(() => mostTrainedLifts(lifts, start), [lifts, start])
  const [picked, setPicked] = useState<string | null>(null)
  const id = picked && top.includes(picked) ? picked : top[0]
  const points = useMemo(() => {
    if (!id) return []
    const sessions = lifts.filter((l) => l.exerciseId === id && (!start || l.date >= start)).map((l) => ({ date: l.date, sets: l.sets }))
    return exerciseSeries(sessions, 'weight_reps').flatMap((p) => (p.e1rm === null ? [] : [{ date: p.date, value: p.e1rm }]))
  }, [lifts, id, start])
  if (!id) return null
  const delta = points.length >= 2 ? points.at(-1)!.value - points[0]!.value : null
  const kg = (v: number) => `${Math.round(v)} kg`
  return (
    <div className="flex flex-col gap-2">
      {top.length > 1 && (
        <div className="-mx-4 flex scroll-px-4 gap-2 overflow-x-auto px-4 pr-8" role="group" aria-label="Lift">
          {top.map((t) => (
            <button key={t} className={`${chip(t === id)} max-w-[220px]`} aria-pressed={t === id} title={names.get(t) ?? 'Lift'} onClick={() => setPicked(t)}>
              {/* A 58-character lift name would make one chip wider than the screen; the full name is in the title. */}
              <span className="block truncate">{names.get(t) ?? 'Lift'}</span>
            </button>
          ))}
        </div>
      )}
      <TrendChart
        hero
        color="var(--pr)"
        title={top.length > 1 ? 'Estimated 1RM' : `Estimated 1RM · ${names.get(id) ?? ''}`}
        aside={delta === null ? undefined : `${delta >= 0 ? '+' : '−'}${Math.abs(Math.round(delta))} kg over ${RANGE_WORD[range]}`}
        points={points}
        format={kg}
        empty={points.length === 1 ? `One session so far: ${kg(points[0]!.value)}. Train it again to see a trend.` : 'No sets of 1–12 reps in this range.'}
      />
    </div>
  )
}

function TrainingProgress({ range }: { range: Range }) {
  const data = useWorkoutProgress()
  const loading = useShowSkeleton(data === undefined)
  const [week, setWeek] = useState(() => weekStart(toLocalDate()))

  const sessionsPerWeek = useMemo(() => {
    if (!data) return []
    const today = toLocalDate()
    const start = rangeStart(range, today)
    return weeklySessions(data.sessionDates, today).filter((r) => !start || r.week >= weekStart(start)).map((r) => ({ label: shortDate(r.week), value: r.sessions }))
  }, [data, range])

  const volumePerWeek = useMemo(() => {
    if (!data) return []
    const today = toLocalDate()
    const start = rangeStart(range, today)
    return weeklyVolume(data.lifts, today).filter((r) => !start || r.week >= weekStart(start)).map((r) => ({ label: shortDate(r.week), value: r.volume }))
  }, [data, range])

  const muscleWeek = useMemo(() => data?.muscleWeeks.find((w) => w.week === week), [data, week])

  if (!data) {
    if (!loading) return null
    return (
      <>
        <ColumnChart title="Workouts per week" data={null} format={String} />
        <RankedBars title="Muscles worked" data={null} format={String} empty="" />
      </>
    )
  }
  const thisWeek = weekStart(toLocalDate())

  return (
    <>
      <StrengthCard lifts={data.lifts} names={data.names} range={range} />
      <ColumnChart title="Workouts per week" data={sessionsPerWeek} format={(v) => `${v} workout${v === 1 ? '' : 's'}`} />
      <ColumnChart title="Volume per week" data={volumePerWeek} format={formatVolume} />

      <div className="-mb-2 flex justify-end">
        <Stepper
          groupLabel="Week"
          prevLabel="Previous week"
          nextLabel="Next week"
          label={week === thisWeek ? 'This week' : `Week of ${shortDate(week)}`}
          canNext={week < thisWeek}
          onPrev={() => setWeek(addDays(week, -7))}
          onNext={() => setWeek(addDays(week, 7))}
        />
      </div>
      <MuscleCard week={muscleWeek} />

      <section className={card}>
        <div className="-mt-2 flex items-center justify-between">
          <h3 className="eyebrow">Recent PRs</h3>
          <Link to="/workout/exercises" className="inline-flex min-h-11 items-center gap-0.5 text-[15px] font-semibold text-fg">
            All exercises <ChevronRight className="size-5" />
          </Link>
        </div>
        {data.recentPrs.length === 0 && <p className="text-[15px] text-muted">Records appear once you beat a previous best.</p>}
        <ul className="divide-y divide-line">
          {data.recentPrs.map((p) => (
            <li key={p.setId}>
              <Link to={`/workout/exercises/${p.exerciseId}`} className="flex min-h-12 flex-col justify-center py-1">
                <span>
                  {p.exerciseName} <span className="text-[15px] text-muted">· {shortDate(p.date)}</span>
                </span>
                <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-pr"><TrophyIcon /> {p.kinds.map((k) => PR_LABEL[k]).join(' · ')}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
