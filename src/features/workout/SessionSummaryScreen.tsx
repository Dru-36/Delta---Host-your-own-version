import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { EqualIcon, Logo, UpIcon } from '../../components/icons'
import { Bone, useShowSkeleton } from '../../components/Skeleton'
import { StatStrip } from '../../components/StatStrip'
import { btn } from '../../components/ui'
import { db } from '../../db/db'
import { toLocalDate } from '../../domain/dates'
import { PR_SHORT_LABEL } from '../../domain/workout/prs'
import type { Change } from '../../domain/workout/summary'
import { useStreak } from '../today/useStreak'
import { formatDate, formatDurationLong, formatMinutes, formatSet, formatVolume } from './format'
import { MusclesWorked } from './MusclesWorked'
import { RecordCard } from './RecordCard'
import { updateRoutineFromSession } from './ops'
import { useFinishSummary } from './queries'
import { OutcomeChip } from './SessionScreen'

const MINUS = '−'



/** Which way a change went, with its size. Volume up is the only one that gets the beat colour. */
function ChangeRow({ label, change, format, praise }: { label: string; change: Change; format: (abs: number) => string; praise: boolean }) {
  const size = format(Math.abs(change.delta))
  const text = change.trend === 'level' ? 'Level' : `${change.trend === 'up' ? '+' : MINUS}${size}`
  const tone = change.trend === 'up' && praise ? 'text-beat' : 'text-muted'
  return (
    <div className="flex min-h-[52px] items-center justify-between gap-3">
      <span className="text-[17px] font-semibold">{label}</span>
      <span className={`font-data tabular inline-flex items-center gap-1 font-semibold ${tone}`}>
        {change.trend === 'up' && praise && <UpIcon />}
        {change.trend === 'level' && <EqualIcon />}
        {text}
      </span>
    </div>
  )
}

export function SessionSummaryScreen() {
  const { id } = useParams()
  const detail = useFinishSummary(id)
  const streak = useStreak()
  const navigate = useNavigate()
  const location = useLocation()
  const loading = useShowSkeleton(detail === undefined)
  const previousId = detail?.summary.previous?.sessionId
  const previousLabel = useLiveQuery(async () => {
    if (!previousId) return null
    const s = await db.workout_session.get(previousId)
    if (!s) return null
    const routine = s.routine_id ? await db.routine.get(s.routine_id) : undefined
    const day = formatDate(new Date(s.started_at), { weekday: false })
    return `${routine?.name ?? 'Workout'}, ${day}`
  }, [previousId])
  const differs = (location.state as { differs?: boolean } | null)?.differs === true

  if (detail === undefined) {
    if (!loading) return null
    return (
      <div className="flex flex-col gap-[18px]" aria-busy="true" aria-label="Loading summary">
        <h1 className="large-title"><Bone className="w-40" /></h1>
        <StatStrip
          stats={[
            { value: null, label: 'Duration' },
            { value: null, label: 'Volume' },
            { value: null, label: 'Sets' },
          ]}
        />
      </div>
    )
  }
  if (detail === null) return <p className="pt-10 text-center text-muted">Workout not found.</p>

  const { session, routine, summary } = detail
  const startedOn = new Date(session.started_at)
  const today = toLocalDate()
  const streakDay = streak && toLocalDate(startedOn) === today && session.finished_at && streak.current > 0 ? streak.current : null
  const dismissRoutine = () => navigate(location.pathname, { replace: true, state: null })
  // Short names, de-duplicated: two kinds can share one ("Most reps").
  const prRows = summary.prs.map((p) => ({ key: p.setId, name: p.name, labels: [...new Set(p.kinds.map((k) => PR_SHORT_LABEL[k]))], set: formatSet(p.set, p.tracking) }))
  const prev = summary.previous

  return (
    <div className="flex flex-col gap-[18px]">
      <header className="flex flex-col items-center gap-2.5 pt-4 text-center">
        <Logo className="size-[54px] text-accent" />
        <h1 className="display text-[44px] leading-none">{routine?.name ?? 'Workout'}</h1>
        <p className="text-[15px] text-muted">
          {formatDate(startedOn, { long: true })}
          {streakDay !== null && <span className="tabular"> · Day {streakDay} of your streak</span>}
        </p>
      </header>

      {/* Working sets: warm-ups never count, as everywhere else that says "Sets". */}
      <StatStrip
        stats={[
          { value: summary.durationMs === null ? '–' : formatDurationLong(summary.durationMs), label: 'Duration' },
          { value: formatVolume(summary.volume), label: 'Volume' },
          { value: summary.workingSets, label: 'Sets' },
        ]}
      />

      {differs && routine && (
        <section className="rounded-2xl border border-line border-l-4 border-l-accent bg-surface px-4 py-3.5">
          <p>Today differed from {routine.name}. Save these changes to the routine?</p>
          <div className="mt-3 flex flex-col gap-2">
            <button
              className={btn.primary}
              onClick={async () => {
                await updateRoutineFromSession(session.id)
                dismissRoutine()
              }}
            >
              Update routine
            </button>
            <button className={btn.secondary} onClick={dismissRoutine}>
              Keep as is
            </button>
          </div>
        </section>
      )}

      {prRows.length > 0 && (
        <RecordCard label={`Records · ${prRows.length} ${prRows.length === 1 ? 'lift' : 'lifts'}`} variant="list">
          {prRows.map((p) => (
            <div key={p.key} className="border-pr-fg/15 py-2.5 not-first:border-t">
              <p className="text-[16px] leading-snug font-bold">{p.name}</p>
              {/* Each kind stays whole, so a line breaks only between them. */}
              <p className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <span className="figure text-[24px] leading-none whitespace-nowrap">{p.set}</span>
                <span className="text-[13px] font-semibold">
                  {p.labels.map((l, i) => (
                    <span key={l}>
                      {i > 0 && ' · '}
                      <span className="whitespace-nowrap">{l}</span>
                    </span>
                  ))}
                </span>
              </p>
            </div>
          ))}
        </RecordCard>
      )}

      {(prev || summary.exercises.length > 0) && (
        <section>
          {prev && (
            <>
              <h2 className="eyebrow mb-1.5">Since last time</h2>
              {previousLabel && <p className="mb-1 text-[13px] text-muted">vs {previousLabel}</p>}
              <div className="tabular divide-y divide-line border-b border-line">
                <ChangeRow label="Volume" change={prev.volume} format={formatVolume} praise />
                {prev.durationMs && (
                  <ChangeRow label="Duration" change={prev.durationMs} format={(ms) => formatMinutes(Math.max(1, Math.round(ms / 60000)))} praise={false} />
                )}
              </div>
            </>
          )}
          <div className="divide-y divide-line">
            {summary.exercises.map((ex) => (
              <div key={ex.exerciseId} className="flex min-h-[52px] items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <Link to={`/workout/exercises/${ex.exerciseId}`} className="block text-[17px] font-semibold">
                    {ex.name}
                  </Link>
                  <span className="tabular block text-[13px] text-muted">
                    {ex.best ? formatSet(ex.best, ex.tracking) : 'Warm-ups only'}
                    {ex.best && ex.previousBest && ex.outcome && ` · was ${formatSet(ex.previousBest, ex.tracking)}`}
                  </span>
                </span>
                <span className="shrink-0 text-[15px]">
                  {ex.best && ex.previousBest && ex.outcome ? (
                    ex.outcome === 'below' ? (
                      <span className="font-semibold text-muted">below last time</span>
                    ) : (
                      <OutcomeChip outcome={ex.outcome} done={ex.best} prev={ex.previousBest} tracking={ex.tracking} />
                    )
                  ) : (
                    ex.best && <span className="text-muted">First time</span>
                  )}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <MusclesWorked muscles={summary.muscles} />

      <button className={`${btn.primary} h-14`} onClick={() => navigate('/', { replace: true })}>
        Done
      </button>
    </div>
  )
}
