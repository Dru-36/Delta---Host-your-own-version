import { lazy, Suspense, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { PageHeader } from '../../components/PageHeader'
import { ChevronRight, TrophyIcon } from '../../components/icons'
import { btn, card } from '../../components/ui'
import { parseLocalDate } from '../../domain/dates'
import { e1rm } from '../../domain/workout/e1rm'
import { PR_LABEL, type Metric } from '../../domain/workout/prs'
import { isWarmup } from '../../domain/workout/sets'
import { bestSet } from '../../domain/workout/summary'
import { useExerciseDetail, type ExerciseDetail } from './exerciseDetailData'
import { capitalise, formatDate, formatDuration, formatSet, formatVolume, setBadge } from './format'

const ExerciseCharts = lazy(() => import('./ExerciseCharts'))

type Tab = 'history' | 'charts' | 'records'

const longDate = (d: string) => formatDate(parseLocalDate(d), { weekday: false })

export function ExerciseDetailScreen() {
  const { id } = useParams()
  const detail = useExerciseDetail(id)
  const [params] = useSearchParams()
  const initialTab = params.get('tab')
  const [tab, setTab] = useState<Tab>(initialTab === 'records' || initialTab === 'charts' ? initialTab : 'history')

  if (detail === undefined) return null
  if (detail === null) return <p className="pt-10 text-center text-muted">Exercise not found.</p>
  const { exercise } = detail

  return (
    <div className="flex flex-col gap-[18px]">
      <PageHeader
        title={exercise.name}
        size={exercise.name.length > 16 ? 'compact' : 'large'}
        subtitle={`${capitalise(exercise.primary_muscle)}${exercise.equipment ? ` · ${exercise.equipment}` : ''}`}
        fallback="/workout"
        trailing={
          <Link to={`/workout/exercises/${exercise.id}/edit`} className={`${btn.ghost} grid place-items-center`}>
            {exercise.is_custom ? 'Edit' : 'Details'}
          </Link>
        }
      />

      <div className="segment grid h-12 grid-cols-3 rounded-xl p-1" role="tablist" aria-label="Sections">
        {(['history', 'charts', 'records'] as Tab[]).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            className={`rounded-lg text-[15px] ${tab === t ? 'segment-on font-semibold' : 'font-medium text-muted'}`}
            onClick={() => setTab(t)}
          >
            {capitalise(t)}
          </button>
        ))}
      </div>

      {detail.history.length === 0 ? (
        <p className={`${card} text-muted`}>No sets logged for this exercise yet.</p>
      ) : tab === 'history' ? (
        <HistoryTab detail={detail} />
      ) : tab === 'charts' ? (
        <Suspense fallback={<p className="py-8 text-center text-muted">Loading charts…</p>}>
          <ExerciseCharts detail={detail} />
        </Suspense>
      ) : (
        <RecordsTab detail={detail} />
      )}
    </div>
  )
}

function HistoryTab({ detail }: { detail: ExerciseDetail }) {
  const tracking = detail.exercise.tracking_type
  return (
    <>
      {detail.history.map((h) => {
        let working = 0
        // The session's best set (by estimated 1RM for weight and reps), marked, with its 1RM beside the date.
        const best = bestSet(h.sets.filter((s) => !isWarmup(s)), tracking)
        const best1rm = tracking === 'weight_reps' && best ? e1rm(best.weight_kg, best.reps) : null
        return (
          <Link key={h.session.id} to={`/workout/history/${h.session.id}`} className={`${card} press block`}>
            <div className="tabular mb-1 flex items-center justify-between gap-2 text-[15px] font-semibold">
              <span>{longDate(h.date)}</span>
              <span className="flex items-center gap-1 font-medium text-muted">
                {best1rm !== null && <span className="whitespace-nowrap">e1RM {Math.round(best1rm)} kg</span>}
                <ChevronRight className="size-5 shrink-0" />
              </span>
            </div>
            {h.note && <p className="text-[15px] text-muted">{h.note}</p>}
            {h.sets.map((s) => {
              if (s.set_type !== 'warmup') working++
              const prs = detail.pr.prs.get(s.id)
              return (
                <div key={s.id} className={`tabular flex flex-wrap items-baseline gap-x-3 ${s === best && h.sets.length > 1 ? 'font-semibold' : ''}`}>
                  <span className={`figure w-6 text-center text-base ${s.set_type === 'normal' ? 'text-muted' : 'text-warn'}`}>
                    {setBadge(s.set_type, working)}
                  </span>
                  <span className="whitespace-nowrap">{formatSet(s, tracking)}</span>
                  {s === best && h.sets.length > 1 && <span className="text-[13px] font-semibold text-muted">Best</span>}
                  {prs && <span className="inline-flex basis-full items-center gap-1 pl-9 text-[13px] font-semibold text-pr"><TrophyIcon /> {prs.map((k) => PR_LABEL[k]).join(' · ')}</span>}
                </div>
              )
            })}
          </Link>
        )
      })}
    </>
  )
}

function RecordsTab({ detail }: { detail: ExerciseDetail }) {
  const entry = detail.pr.records.get(detail.exercise.id)
  if (!entry) return <p className={`${card} text-muted`}>No records yet.</p>
  const { records, holders } = entry
  const dateOf = (m: Metric) => {
    const set = holders[m] ? detail.pr.sets.get(holders[m]!) : undefined
    const session = set && detail.history.find((h) => h.session.id === set.session_id)
    return session ? longDate(session.date) : ''
  }
  const tiles: { metric: Metric; value: string }[] = []
  const kg = (v: number) => `${Math.round(v * 10) / 10} kg`
  if (records.weight !== undefined) tiles.push({ metric: 'weight', value: kg(records.weight) })
  if (records.e1rm !== undefined) tiles.push({ metric: 'e1rm', value: kg(records.e1rm) })
  if (records.volume !== undefined) tiles.push({ metric: 'volume', value: formatVolume(records.volume) })
  if (records.reps !== undefined) tiles.push({ metric: 'reps', value: `${records.reps} reps` })
  if (records.added_weight !== undefined) tiles.push({ metric: 'added_weight', value: `+${kg(records.added_weight)}` })
  if (records.distance !== undefined) tiles.push({ metric: 'distance', value: `${Math.round(records.distance * 100) / 100} km` })
  if (records.duration !== undefined) tiles.push({ metric: 'duration', value: formatDuration(records.duration) })
  const repsAtWeight = [...records.repsAtWeight.entries()].sort((a, b) => b[0] - a[0]).slice(0, 8)

  return (
    <>
      <section aria-label="Records">
        <h2 className="eyebrow mb-1">Records</h2>
        {tiles.map((t) => (
          <div key={t.metric} className="flex min-h-[52px] items-center justify-between border-b border-line">
            <span>
              <span className="block text-[15px]">{PR_LABEL[t.metric]}</span>
              <span className="block text-[13px] text-muted">{dateOf(t.metric)}</span>
            </span>
            <span className="figure text-[22px]">{t.value}</span>
          </div>
        ))}
      </section>
      {repsAtWeight.length > 0 && (
        <section className={card}>
          <h3 className="eyebrow mb-1">Most reps at each weight</h3>
          <table className="tabular w-full text-[15px]">
            <tbody>
              {repsAtWeight.map(([w, r]) => (
                <tr key={w} className="border-b border-line last:border-0">
                  <td className="py-1.5 text-muted">{kg(w)}</td>
                  <td className="py-1.5 text-right">{r} reps</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <p className="text-[13px] text-muted">Warm-up sets never count towards records.</p>
    </>
  )
}
