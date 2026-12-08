import { RecoveryDial } from './HealthDials'
import { Link } from 'react-router'
import { ChevronRight } from '../../components/icons'
import { card } from '../../components/ui'
import { bandColor } from '../../components/dialMath'
import { trendVs, usualOf } from '../../domain/health/usual'
import type { TermKey } from '../../domain/health/recovery'
import { HealthPage, Needs, Trend, useHealth, useHealthDate } from './HealthPage'
import { CoachCard, KpiPanel, KpiRow, UsualFoot, type Chip } from './Kpi'
import { healthPath, signed } from './format'

const BAND = { green: 'Ready to push', yellow: 'Steady', red: 'Low' } as const
const PUSH = { green: 'Ready to push. Go for it today.', yellow: 'Steady. Take it as it comes.', red: 'Low. Go easy today.' } as const
const SHORT: Record<TermKey, string> = { hrv: 'HRV', restingHr: 'Resting HR', sleep: 'Sleep', breathing: 'Breathing', skinTemp: 'Skin temp' }

const WHY = {
  'no-hrv-tonight': 'No HRV came in for last night. Wear your Fitbit to sleep tonight.',
  'too-few-nights': 'Recovery compares you with your own baseline, which needs 7 nights of HRV. Wear your Fitbit to sleep tonight.',
  'stale-baseline': 'There was a gap in your data, so Recovery is rebuilding your baseline. Wear your Fitbit to sleep tonight.',
} as const

const skinDev = (d: { skin_temp_c: number | null; skin_temp_baseline_c: number | null }) =>
  d.skin_temp_c != null && d.skin_temp_baseline_c != null ? d.skin_temp_c - d.skin_temp_baseline_c : null

export function RecoveryScreen() {
  const date = useHealthDate()
  const view = useHealth(date, true)
  const s = view.scores
  const r = s?.recovery
  const row = view.days.find((d) => d.date === date)
  const vital = (k: string) => s?.healthMonitor.vitals.find((v) => v.key === k)?.value ?? null

  // Today against the mean of the 30 days before it.
  const hrv = vital('hrv')
  const rhr = vital('restingHr')
  const breathing = vital('breathing')
  const skin = row ? skinDev(row) : null
  const sleep = s?.sleep.performance?.score ?? null
  const u = {
    hrv: usualOf(view.days, date, (d) => d.hrv_ms),
    rhr: usualOf(view.days, date, (d) => d.resting_hr),
    breathing: usualOf(view.days, date, (d) => d.breathing_rate),
    skin: usualOf(view.days, date, skinDev),
    sleep: (() => {
      const prior = view.trend.filter((p) => p.date < date && p.sleep != null).map((p) => p.sleep!)
      return prior.length < 5 ? null : prior.reduce((a, v) => a + v, 0) / prior.length
    })(),
  }
  const trends: Record<TermKey, ReturnType<typeof trendVs>> = {
    hrv: trendVs(hrv, u.hrv),
    restingHr: trendVs(rhr, u.rhr),
    breathing: trendVs(breathing, u.breathing),
    skinTemp: trendVs(skin, u.skin, 0.2),
    sleep: trendVs(sleep, u.sleep),
  }

  const scored = r?.status === 'scored' ? r : null
  // The coach chips: what moved the score most, with the arrow of the reading and the colour of its effect.
  const chips: Chip[] = scored
    ? [...scored.drivers]
        .filter((d) => d.points !== 0)
        .sort((a, b) => Math.abs(b.points) - Math.abs(a.points))
        .slice(0, 3)
        .map((d) => ({ label: SHORT[d.key], arrow: trends[d.key] ?? undefined, good: d.points > 0 }))
    : []

  return (
    <HealthPage title="Recovery" size="large" date={date} view={view}>
      {s && r && (
        <>
          <div className="flex flex-col items-center gap-2.5">
            <RecoveryDial scores={s} date={date} size="lg" />
            {scored && (
              <span className="flex h-7 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-[13px] font-bold">
                <span aria-hidden className="size-2 rounded-[2px]" style={{ background: bandColor(scored.band) }} />
                {BAND[scored.band]}
              </span>
            )}
          </div>
          {r.status !== 'scored' && (
            <Needs>
              {r.nights < r.needed && <span className="tabular font-semibold">{Math.min(r.nights, r.needed)} of {r.needed} nights. </span>}
              {WHY[r.reason]}
            </Needs>
          )}
          <KpiPanel label="What moved it" foot={<UsualFoot />}>
            <KpiRow label="Heart rate variability" value={hrv == null ? '–' : String(Math.round(hrv))} unit="ms" usual={u.hrv == null ? null : `usual ${Math.round(u.hrv)}`} trend={trends.hrv} />
            <KpiRow label="Resting heart rate" value={rhr == null ? '–' : String(Math.round(rhr))} unit="bpm" usual={u.rhr == null ? null : `usual ${Math.round(u.rhr)}`} trend={trends.restingHr} better="down" />
            <KpiRow label="Breathing rate" value={breathing == null ? '–' : breathing.toFixed(1)} usual={u.breathing == null ? null : `usual ${u.breathing.toFixed(1)}`} trend={trends.breathing} better={null} />
            <KpiRow label="Skin temperature" value={skin == null ? '–' : `${signed(skin, 1)}°`} usual={u.skin == null ? null : `usual ${signed(u.skin, 1)}°`} trend={trends.skinTemp} better={null} />
            <KpiRow label="Sleep performance" value={sleep == null ? '–' : `${Math.round(sleep)}%`} usual={u.sleep == null ? null : `usual ${Math.round(u.sleep)}%`} trend={trends.sleep} />
          </KpiPanel>
          {scored && (
            <CoachCard chips={chips}>
              {PUSH[scored.band]}
              {scored.confidence === 'building' && <span className="mt-1 block text-[13px] font-normal text-muted">Your baseline is still building; it settles after 14 nights.</span>}
            </CoachCard>
          )}
          {/* The vitals' ranges live on Health Monitor. */}
          <Link to={healthPath('monitor', date)} className={`${card} press flex min-h-14 items-center gap-3 !py-0`}>
            <span aria-hidden className="size-2.5 rounded-full bg-beat" />
            <span className="eyebrow min-w-0 flex-1 !text-fg">Health Monitor</span>
            <span className="tabular text-[15px] text-muted">
              {s.healthMonitor.measured > 0 ? `${s.healthMonitor.inRange} of ${s.healthMonitor.measured} in range` : 'Building your ranges'}
            </span>
            <ChevronRight className="size-4 text-muted" />
          </Link>
          <Trend domain={[0, 100]} title="Recovery, 30 days" points={view.trend.map((p) => ({ date: p.date, value: p.recovery }))} color="var(--fg)" format={(v) => `${Math.round(v)}%`} />
        </>
      )}
    </HealthPage>
  )
}
