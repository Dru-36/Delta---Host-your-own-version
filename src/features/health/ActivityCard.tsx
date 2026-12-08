import { useMemo } from 'react'
import { card } from '../../components/ui'
import { addDays, parseLocalDate, toLocalDate, type LocalDate } from '../../domain/dates'
import { activityDay, hasSteps, stepsGoal, ACTIVITY } from '../../domain/health/activity'
import { useProfile } from '../body/queries'
import { updatedAt } from './format'
import { useHealthDays } from './queries'
import { useHealthSyncNote } from './useHealth'

const n = (v: number) => v.toLocaleString('en-GB')
const LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
/** Mini chart height in px; the tallest bar reaches the top. */
const CHART_H = 44

/**
 * Today, under Health Monitor: steps against your goal and your usual, Active Zone Minutes for the
 * week, and the week's steps day by day. Not shown for a future day or before any steps arrive.
 */
export function ActivityCard({ date }: { date: LocalDate }) {
  const today = toLocalDate()
  // Reaches back far enough for both "usual" (30 prior days) and Monday of the week.
  const days = useHealthDays(addDays(date, -ACTIVITY.usualWindowDays))
  const profile = useProfile()
  const note = useHealthSyncNote()
  const goal = stepsGoal(profile?.steps_goal)
  const a = useMemo(() => (days ? activityDay(days, date, today, goal) : null), [days, date, today, goal])

  if (!days || !a || date > today || !hasSteps(days)) return null

  const pctLabel = `${Math.round(a.pct * 100)}%`
  const usual = a.usual !== null ? ` · usual ${n(a.usual)}` : ''
  const note2 = a.met ? `Goal met${usual}` : a.steps !== null ? `${Math.round((a.steps / a.goal) * 100)}% of ${n(a.goal)}${usual}` : `Goal ${n(a.goal)}${usual}`
  const summary = [
    a.steps !== null ? `Steps: ${n(a.steps)}${date === today && !a.met ? ' so far' : ''}, ${a.met ? 'goal met' : `goal ${n(a.goal)}`}` : 'Steps: no data yet',
    a.usual !== null ? `usual ${n(a.usual)} a day` : null,
    `Active Zone Minutes: ${a.azmWeek} of ${a.azmTarget} this week`,
  ]
    .filter(Boolean)
    .join('. ')

  const max = Math.max(a.goal * 1.2, ...a.week.map((d) => d.steps ?? 0))
  const goalLine = Math.round((a.goal / max) * CHART_H)
  const lastGood = note?.okAt
  const azmPct = Math.min(1, a.azmWeek / a.azmTarget)

  return (
    <section aria-label={summary} className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="serif text-[22px] leading-none font-medium">Activity</h2>
        {date === today && lastGood && <span className="tabular text-[13px] whitespace-nowrap text-muted">Updated {updatedAt(lastGood)}</span>}
      </div>
      <div className={card}>
        <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-4">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="eyebrow">Steps</span>
            <span className="figure text-[40px] leading-[0.95] whitespace-nowrap">{a.steps !== null ? n(a.steps) : '–'}</span>
            <span className="block h-2 overflow-hidden rounded bg-surface-2" aria-hidden="true">
              <span className={`block h-full rounded ${a.met ? 'bg-beat' : 'bg-fg'}`} style={{ width: pctLabel }} />
            </span>
            <span className={`tabular truncate text-[13px] ${a.met ? 'font-semibold text-beat' : 'text-muted'}`}>{note2}</span>
          </div>
          <div className="flex min-w-0 flex-col gap-1.5 border-l border-line pl-4">
            <span className="eyebrow whitespace-nowrap">Zone min</span>
            <span className="figure text-[40px] leading-[0.95] whitespace-nowrap">
              {a.azmWeek}
              <span className="text-[15px] text-muted"> /{a.azmTarget}</span>
            </span>
            <span className="block h-2 overflow-hidden rounded bg-surface-2" aria-hidden="true">
              <span className="block h-full rounded bg-fg" style={{ width: `${Math.round(azmPct * 100)}%` }} />
            </span>
            <span className="text-[13px] whitespace-nowrap text-muted">This week</span>
          </div>
        </div>
        <div aria-hidden="true" className="mt-3.5 border-t border-line pt-3">
          <div className="relative grid grid-cols-7 items-end gap-2.5" style={{ height: CHART_H }}>
            <span className="absolute inset-x-0 border-t border-dashed border-muted opacity-60" style={{ bottom: goalLine }} />
            {a.week.map((d) => {
              const h = d.steps !== null ? Math.max(4, Math.round((d.steps / max) * CHART_H)) : 0
              const fill = d.isDate ? 'border-2 border-fg' : d.met ? 'bg-beat' : 'bg-fg'
              return <span key={d.date} className={`block rounded-t-[4px] rounded-b-[2px] ${h === 0 ? '' : fill}`} style={{ height: h }} />
            })}
          </div>
          <div className="mt-1.5 grid grid-cols-7 gap-2.5">
            {a.week.map((d) => (
              <span key={d.date} className={`text-center text-[11px] font-semibold ${d.isDate ? 'text-fg' : 'text-muted'}`}>
                {LETTERS[parseLocalDate(d.date).getDay()]}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
