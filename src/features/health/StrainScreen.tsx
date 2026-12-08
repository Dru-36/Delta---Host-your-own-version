import { Link } from 'react-router'
import { addDays, toLocalDate } from '../../domain/dates'
import { matchWorkouts } from '../../domain/health/fitbitWorkouts'
import { trendVs, usualOf, usualPerDay } from '../../domain/health/usual'
import { card } from '../../components/ui'
import { formatDurationLong } from '../workout/format'
import { useSessionHistory } from '../workout/queries'
import { StrainDial } from './HealthDials'
import { ChevronRight } from '../../components/icons'
import { HealthPage, Needs, Trend, useHealth, useHealthDate } from './HealthPage'
import { CoachCard, KpiPanel, KpiRow, UsualFoot } from './Kpi'
import { useFitbitWorkouts } from './queries'
import { hm } from './format'

const low = (d: { zone_light_min: number | null; zone_moderate_min: number | null }) =>
  d.zone_light_min == null && d.zone_moderate_min == null ? null : (d.zone_light_min ?? 0) + (d.zone_moderate_min ?? 0)
const high = (d: { zone_vigorous_min: number | null; zone_peak_min: number | null }) =>
  d.zone_vigorous_min == null && d.zone_peak_min == null ? null : (d.zone_vigorous_min ?? 0) + (d.zone_peak_min ?? 0)
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })

export function StrainScreen() {
  const date = useHealthDate()
  const view = useHealth(date, true)
  const history = useSessionHistory()
  const workouts = useFitbitWorkouts(addDays(date, -1))
  const s = view.scores
  const zones = s?.strain.zones
  const t = s?.strain.target
  const row = view.days.find((d) => d.date === date)
  const today = date === toLocalDate()

  // WHOOP's four rows: easy and hard zone time, lifting, steps; each against the 30 days before.
  const strengthByDate: Record<string, number> = {}
  for (const h of history ?? []) {
    const d = toLocalDate(new Date(h.session.started_at))
    strengthByDate[d] = (strengthByDate[d] ?? 0) + h.durationMs / 60000
  }
  const zLow = zones ? zones.light + zones.moderate : null
  const zHigh = zones ? zones.vigorous + zones.peak : null
  const strength = strengthByDate[date] ?? 0
  const steps = row?.steps ?? null
  const u = {
    low: usualOf(view.days, date, low),
    high: usualOf(view.days, date, high),
    strength: history ? usualPerDay(strengthByDate, date) : null,
    steps: usualOf(view.days, date, (d) => d.steps),
  }

  // Today's sessions, each with its Fitbit calories when the watch recorded it; then Fitbit-only workouts.
  const lifts = (history ?? []).filter((h) => toLocalDate(new Date(h.session.started_at)) === date)
  const dayWorkouts = (workouts ?? []).filter((w) => w.date === date && !w.hidden)
  const matched = matchWorkouts(dayWorkouts, lifts.map((l) => l.session))
  const kcalFor = new Map<string, number | null>()
  for (const [wid, sid] of matched) kcalFor.set(sid, dayWorkouts.find((w) => w.id === wid)?.kcal ?? null)
  const fitbitOnly = dayWorkouts.filter((w) => !matched.has(w.id))

  return (
    <HealthPage title="Strain" date={date} view={view}>
      {s && t && (
        <>
          <div className="flex flex-col items-center gap-2.5">
            <StrainDial scores={s} date={date} size="lg" />
            <p className="tabular text-[15px] text-muted">
              Target <span className="font-semibold text-fg">{Math.round(t.low)} – {Math.round(t.high)}</span>
              {s.strain.value != null && s.strain.value >= t.high ? ' · reached' : today ? ' today' : ''}
            </p>
          </div>
          {zones ? (
            <KpiPanel label="Time in heart-rate zones" foot={<UsualFoot />}>
              <KpiRow label="Heart-rate zones 1–3" value={hm(zLow!)} usual={u.low == null ? null : `usual ${hm(u.low)}`} trend={trendVs(zLow, u.low)} />
              <KpiRow label="Heart-rate zones 4–5" value={hm(zHigh!)} usual={u.high == null ? null : `usual ${hm(u.high)}`} trend={trendVs(zHigh, u.high, 2)} />
              <KpiRow label="Strength activity" value={hm(strength)} usual={u.strength == null ? null : `usual ${hm(u.strength)}`} trend={trendVs(strength, u.strength, 2)} />
              <KpiRow label="Steps" value={steps == null ? '–' : steps.toLocaleString('en-GB')} usual={u.steps == null ? null : `usual ${Math.round(u.steps).toLocaleString('en-GB')}`} trend={trendVs(steps, u.steps)} />
            </KpiPanel>
          ) : (
            <Needs>No heart-rate zone data for this day yet. Wear your Fitbit through the day and it fills in as it syncs.</Needs>
          )}
          {/* Today's zones are partial and refetched at most hourly, so the number isn't final. */}
          <CoachCard>
            {s.strain.value != null && s.strain.value >= t.high
              ? `Target reached.${today ? ' Rest easy tonight; any more is optional.' : ''}`
              : today
                ? `Aim for ${Math.round(t.low)}–${Math.round(t.high)} today.`
                : `Target was ${Math.round(t.low)}–${Math.round(t.high)}.`}
            {today && s.strain.value != null && <span className="mt-1 block text-[13px] font-normal text-muted">So far today. It updates as your Fitbit syncs.</span>}
          </CoachCard>
          {(lifts.length > 0 || fitbitOnly.length > 0) && (
            <section aria-label="Activities">
              <h2 className="serif mb-2 text-[22px]">Activities</h2>
              <div className={`${card} !py-0`}>
                {lifts.map((l) => {
                  const kcal = kcalFor.get(l.session.id)
                  return (
                    <Link key={l.session.id} to={`/workout/history/${l.session.id}`} className="press flex min-h-[58px] items-center gap-3 border-b border-line last:border-0">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[17px] font-semibold">{l.title}</span>
                        <span className="tabular block text-[13px] text-muted">{clock(l.session.started_at)} · {formatDurationLong(l.durationMs)} · {l.sets} sets</span>
                      </span>
                      {kcal != null && (
                        <span className="figure text-[24px] whitespace-nowrap">
                          {Math.round(kcal)}
                          <span className="ml-0.5 text-[14px] text-muted">kcal</span>
                        </span>
                      )}
                      <ChevronRight className="size-4 text-muted" />
                    </Link>
                  )
                })}
                {fitbitOnly.map((w) => (
                  <Link key={w.id} to={`/workout/fitbit/${w.id}`} className="press flex min-h-[58px] items-center gap-3 border-b border-line last:border-0">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[17px] font-semibold">
                        {w.name} <span className="font-normal text-muted">· from Fitbit</span>
                      </span>
                      <span className="tabular block text-[13px] text-muted">
                        {clock(w.start_time)} · {hm(w.active_min ?? 0)}
                        {w.avg_hr != null ? ` · ${Math.round(w.avg_hr)} bpm` : ''}
                      </span>
                    </span>
                    {w.kcal != null && (
                      <span className="figure text-[24px] whitespace-nowrap">
                        {Math.round(w.kcal)}
                        <span className="ml-0.5 text-[14px] text-muted">kcal</span>
                      </span>
                    )}
                    <ChevronRight className="size-4 text-muted" />
                  </Link>
                ))}
              </div>
            </section>
          )}
          <Trend domain={[0, 21]} ticks={[0, 7, 14, 21]} title="Strain, 30 days" points={view.trend.map((p) => ({ date: p.date, value: p.strain }))} color="var(--strain)" format={(v) => v.toFixed(1)} />
        </>
      )}
    </HealthPage>
  )
}
