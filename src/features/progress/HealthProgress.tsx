import { useMemo } from 'react'
import { Link } from 'react-router'
import { ChevronRight } from '../../components/icons'
import { card, well } from '../../components/ui'
import { addDays, daysBetween, toLocalDate } from '../../domain/dates'
import { mondayOfDate, weeklyPulseAge } from '../../domain/health'
import type { Range } from '../../domain/workout/series'
import { deltaWords } from '../health/pulseAgeFormat'
import { useHealth, useHealthInputs } from '../health/useHealth'
import { DailyTrendChart, type Point } from './charts'

const WINDOW: Record<Range, number | null> = { '1M': 30, '3M': 90, '1Y': 365, ALL: null }

const CAT = { poor: 'Poor', fair: 'Fair', good: 'Good', excellent: 'Excellent', superior: 'Superior' } as const

const pts = (rows: { date: string; v: number | null }[]): Point[] => rows.flatMap((r) => (r.v == null ? [] : [{ date: r.date, value: r.v }]))

/** Progress › Health: trends for each score and signal, then Fitness level and Pulse Age. */
export function HealthProgress({ range }: { range: Range }) {
  const today = toLocalDate()
  // "All" reaches back to the first stored night.
  const first = useHealth(today)
  const n = WINDOW[range] ?? Math.max(30, Math.min(400, first.days[0] ? daysBetween(first.days[0].date, today) + 1 : 30))
  const h = useHealth(today, n)
  // The same week, from the same function, as the Pulse Age screen's latest: the last Monday that has passed.
  const inputs = useHealthInputs()
  const week = useMemo(() => {
    if (!inputs) return null
    const monday = addDays(mondayOfDate(today), -7)
    return weeklyPulseAge(inputs.days, monday, today, inputs.profile, inputs.context, 0).at(-1) ?? null
  }, [inputs, today])
  const rows = useMemo(() => {
    const from = h.trend[0]?.date ?? today
    return h.days.filter((d) => d.date >= from)
  }, [h.days, h.trend, today])

  if (h.loading) return null
  if (!h.hasRows) {
    return (
      <p className={`${well} text-[17px]`}>
        No health data yet. <Link to="/settings" className="text-fg underline underline-offset-4">Connect Fitbit in Settings</Link> for recovery and sleep.
      </p>
    )
  }
  const fit = h.scores!.fitness
  const age = week?.result
  const sleepPts = pts(h.trend.map((p) => ({ date: p.date, v: p.sleep })))
  // Sleep scores run high, so 50–100 shows the movement; a night below 50 brings back the full scale.
  const sleepLow = sleepPts.length > 0 && Math.min(...sleepPts.map((p) => p.value)) < 50
  return (
    <>
      <DailyTrendChart title="Recovery" domain={[0, 100]} points={pts(h.trend.map((p) => ({ date: p.date, v: p.recovery })))} ticks={[0, 25, 50, 75, 100]} format={(v) => `${Math.round(v)}%`} color="var(--chart)" empty="Recovery appears after 7 nights of HRV." />
      <DailyTrendChart title="Sleep performance" domain={sleepLow ? [0, 100] : [50, 100]} ticks={sleepLow ? [0, 25, 50, 75, 100] : [50, 60, 70, 80, 90, 100]} points={sleepPts} format={(v) => `${Math.round(v)}%`} color="var(--sleep)" empty="Sleep appears after your first night." />
      <DailyTrendChart title="Strain" domain={[0, 21]} ticks={[0, 7, 14, 21]} points={pts(h.trend.map((p) => ({ date: p.date, v: p.strain })))} format={(v) => v.toFixed(1)} color="var(--chart)" empty="Strain appears once heart-rate zones sync." />
      <DailyTrendChart title="HRV" points={pts(rows.map((d) => ({ date: d.date, v: d.hrv_ms })))} format={(v) => `${Math.round(v)} ms`} color="var(--sleep)" empty="HRV appears after a few nights." />
      <DailyTrendChart title="Resting heart rate" points={pts(rows.map((d) => ({ date: d.date, v: d.resting_hr })))} format={(v) => `${Math.round(v)} bpm`} color="var(--sleep)" empty="Resting heart rate appears after a few days." />
      <DailyTrendChart title="Steps" points={pts(rows.map((d) => ({ date: d.date, v: d.steps })))} format={(v) => Math.round(v).toLocaleString('en-GB')} color="var(--chart)" empty="Steps appear once Fitbit syncs." />

      <section className={well} aria-label="Fitness level">
        <h3 className="eyebrow">Fitness level</h3>
        {fit.status === 'ok' ? (
          <>
            <p className="figure text-[40px]">
              {fit.vo2max.toFixed(1)} <span className="font-sans text-[15px] font-normal text-muted">VO₂ max</span>
            </p>
            <p className="text-[15px] text-muted">
              {CAT[fit.category]} for your age and sex, {Math.round(fit.percentile)}th percentile{fit.stale ? '. Older reading.' : '.'}
            </p>
          </>
        ) : fit.status === 'needs-profile' ? (
          <p className="text-[15px] text-muted">Add your {fit.missing.map((m) => (m === 'sex' ? 'sex' : 'date of birth')).join(' and ')} to see your category.</p>
        ) : (
          <p className="text-[15px] text-muted">Needs a VO₂ max. Fitbit estimates it from outdoor runs or walks with GPS, so go for one with your watch and phone.</p>
        )}
      </section>

      <Link to="/health/age" state={{ from: '/progress' }} className={`${card} press flex items-center gap-3`}>
        <div className="min-w-0 flex-1">
          <h3 className="eyebrow">Pulse Age</h3>
          {!age ? null : age.status === 'ok' ? (
            <>
              <p className="figure text-[40px]">
                {age.pulseAge.toFixed(1)} <span className="font-sans text-[15px] font-normal text-muted">years, an estimate</span>
              </p>
              <p className="tabular text-[15px] text-muted">
                {deltaWords(age.deltaYears)}
                {deltaWords(age.deltaYears).startsWith('About') ? ' ' : ' than '}your age of {Math.floor(age.age)}.
                {week?.calibrating ? ' Still provisional.' : ''}
              </p>
            </>
          ) : age.status === 'needs-profile' ? (
            <p className="text-[15px] text-muted">Add your {age.missing.map((m) => (m === 'sex' ? 'sex' : 'date of birth')).join(' and ')} to estimate it.</p>
          ) : age.status === 'needs-vo2max' ? (
            <p className="text-[15px] text-muted">Needs a VO₂ max. Fitbit estimates it from outdoor runs or walks with GPS.</p>
          ) : (
            <p className="text-[15px] text-muted">Needs more days of data ({age.status === 'insufficient-data' ? `${age.terms} of ${age.needed} signals so far` : 'no signals yet'}).</p>
          )}
        </div>
        <ChevronRight className="shrink-0 text-muted" />
      </Link>
    </>
  )
}
