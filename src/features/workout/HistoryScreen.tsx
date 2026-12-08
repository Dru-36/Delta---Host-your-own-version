import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { ChevronLeft, ChevronRight } from '../../components/icons'
import { PageHeader } from '../../components/PageHeader'
import { Bone, useShowSkeleton } from '../../components/Skeleton'
import { btn, card } from '../../components/ui'
import { withViewTransition } from '../../components/viewTransition'
import { addDays, parseLocalDate, toLocalDate } from '../../domain/dates'
import { useFitbitWorkouts } from '../health/queries'
import type { FitbitWorkout } from '../../db/types'
import { fitbitPath, workoutMinutes } from './fitbitFormat'
import { formatRange, formatVolume } from './format'
import { groupByWeek, mergeHistory, type HistoryEntry } from './historyWeeks'
import { useSessionHistory, type SessionSummary } from './queries'

const dow = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'short' })
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** One line per workout: day, name, one figure, and a lime dot when it set records. Inside a week's card. */
const rowCls = 'flex min-h-12 items-center gap-2.5 border-t border-line py-2'

/** "Fri 23", muted, at the left of every row. */
function DayCell({ d }: { d: Date | null }) {
  return (
    <span className="tabular w-[52px] shrink-0 text-[13px] font-semibold whitespace-nowrap text-muted">
      {d ? `${dow(d)} ${d.getDate()}` : <Bone className="w-10" />}
    </span>
  )
}

/** One finished workout. With `s` null it's the loading skeleton, in the same layout. */
function SessionRow({ s }: { s: SessionSummary | null }) {
  const body = (
    <>
      <DayCell d={s ? new Date(s.session.started_at) : null} />
      <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{s ? s.title : <Bone className="w-28" />}</span>
      {s && <span className="tabular shrink-0 text-[13px] whitespace-nowrap text-muted">{formatVolume(s.volume)}</span>}
      {s && s.prs > 0 && (
        <>
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-pr-fill" />
          <span className="sr-only">, {plural(s.prs, 'personal record')}</span>
        </>
      )}
    </>
  )
  if (!s) return <div className={rowCls}>{body}</div>
  return (
    <Link to={`/workout/history/${s.session.id}`} className={`${rowCls} press`}>
      {body}
    </Link>
  )
}

/** A workout only Fitbit recorded: the same row, its figure marked "Fitbit". */
function FitbitRow({ w }: { w: FitbitWorkout }) {
  return (
    <Link to={fitbitPath(w.id)} className={`${rowCls} press`}>
      <DayCell d={new Date(`${w.date}T12:00:00`)} />
      <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{w.name}</span>
      <span className="tabular shrink-0 text-[13px] whitespace-nowrap text-muted">Fitbit · {workoutMinutes(w)} min</span>
    </Link>
  )
}

const EntryRow = ({ e }: { e: HistoryEntry<SessionSummary> }) =>
  e.kind === 'session' ? <SessionRow s={e.summary} /> : <FitbitRow w={e.workout} />
const entryKey = (e: HistoryEntry<SessionSummary>) => (e.kind === 'session' ? e.summary.session.id : e.workout.id)

/** "3 workouts · 39.9 t" and, when any, the week's records in the record colour. */
function WeekTotals({ items }: { items: HistoryEntry<SessionSummary>[] }) {
  const sessions = items.flatMap((e) => (e.kind === 'session' ? [e.summary] : []))
  const volume = sessions.reduce((a, s) => a + s.volume, 0)
  const prs = sessions.reduce((a, s) => a + s.prs, 0)
  return (
    <span className="tabular mt-1 block text-[13px] font-normal text-muted">
      {plural(items.length, 'workout')}
      {volume > 0 && <> · {formatVolume(volume)}</>}
      {prs > 0 && <span className="font-semibold text-pr"> · {plural(prs, 'record')}</span>}
    </span>
  )
}

/** "This week", "Last week", else "12 – 18 Oct". */
const weekLabel = (w: { monday: string; label: string }) =>
  w.label === 'This week' || w.label === 'Last week' ? w.label : formatRange(parseLocalDate(w.monday), parseLocalDate(addDays(w.monday, 6)))

export function HistoryScreen() {
  const sessions = useSessionHistory()
  const fitbit = useFitbitWorkouts('2000-01-01')
  const history = useMemo(() => (sessions && fitbit ? mergeHistory(sessions, fitbit) : undefined), [sessions, fitbit])
  const loading = useShowSkeleton(history === undefined)
  const [view, setView] = useState<'list' | 'calendar'>('list')
  const [month, setMonth] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  const [day, setDay] = useState<string | null>(null)

  const byDay = useMemo(() => {
    const m = new Map<string, HistoryEntry<SessionSummary>[]>()
    for (const e of history ?? []) m.set(e.date, [...(m.get(e.date) ?? []), e])
    return m
  }, [history])

  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const lead = month.getDay()
  const shift = (n: number) => {
    setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1))
    setDay(null)
  }

  return (
    <div className="flex flex-col gap-[18px]">
      <PageHeader title="History" backTo="/workout" />
      <div role="group" aria-label="View" className="segment grid h-12 grid-cols-2 rounded-xl p-1">
        {(['list', 'calendar'] as const).map((v) => (
          <button
            key={v}
            aria-pressed={view === v}
            className={`rounded-lg text-[15px] ${view === v ? 'segment-on font-semibold' : 'font-medium text-muted'}`}
            onClick={() => withViewTransition(() => setView(v))}
          >
            {v === 'list' ? 'List' : 'Calendar'}
          </button>
        ))}
      </div>

      {history && history.length === 0 && <p className={`${card} text-muted`}>No workouts logged yet.</p>}

      {view === 'list' &&
        history &&
        groupByWeek(history, undefined, (e) => e.date).map((w) => (
          <section key={w.monday} aria-label={weekLabel(w)} className={`${card} pt-3.5 pb-1`}>
            <h2 className="mb-2">
              <span className="serif block text-[22px] leading-none">{weekLabel(w)}</span>
              <span className="sr-only"> · </span>
              <WeekTotals items={w.items} />
            </h2>
            {w.items.map((e) => <EntryRow key={entryKey(e)} e={e} />)}
          </section>
        ))}
      {view === 'list' && loading && (
        <div className={`${card} pt-1 pb-1 [&>:first-child]:border-t-0`} aria-busy="true" aria-label="Loading workouts">
          {[0, 1, 2, 3].map((i) => <SessionRow key={i} s={null} />)}
        </div>
      )}

      {view === 'calendar' && (
        <>
          <div className="flex items-center justify-between">
            <button className={btn.icon} aria-label="Previous month" onClick={() => shift(-1)}><ChevronLeft /></button>
            <span className="serif text-[22px]">{month.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</span>
            <button className={btn.icon} aria-label="Next month" onClick={() => shift(1)}><ChevronRight /></button>
          </div>
          <div className="eyebrow grid grid-cols-7 gap-1 text-center">
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i}>{d}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-2">
            {Array.from({ length: lead }, (_, i) => <span key={`lead${i}`} />)}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const key = toLocalDate(new Date(month.getFullYear(), month.getMonth(), i + 1))
              const has = byDay.has(key)
              return (
                <button
                  key={key}
                  onClick={() => setDay(has ? key : null)}
                  className={`aspect-square rounded-[10px] text-[15px] ${day === key ? 'border-2 border-fg bg-accent font-bold text-accent-fg' : has ? 'bg-accent font-bold text-accent-fg' : 'border border-dashed border-line text-muted'}`}
                >
                  {i + 1}
                </button>
              )
            })}
          </div>
          {day && (
            <div className={`${card} pt-1 pb-1 [&>:first-child]:border-t-0`}>
              {byDay.get(day)?.map((e) => <EntryRow key={entryKey(e)} e={e} />)}
            </div>
          )}
        </>
      )}
    </div>
  )
}
