import { useMemo, useState } from 'react'
import { clockLabel } from '../../domain/health'
import { nightClock, nightFacts, nightSentence, usualNight, type StageCode } from '../../domain/health/sleepTimeline'
import { rate } from '../../domain/health/usual'
import { Figure } from '../../components/StatStrip'
import { card } from '../../components/ui'
import { ChevronRight } from '../../components/icons'
import { SleepDial } from './HealthDials'
import { HealthPage, Needs, Row, Trend, useHealth, useHealthDate } from './HealthPage'
import { CoachCard, KpiPanel, KpiRow, RatingFoot, type Chip } from './Kpi'
import { NightTimeline, STAGE } from './NightTimeline'
import { hm } from './format'

const STAGE_KEYS = [
  { code: 'd', key: 'deepMin' },
  { code: 'r', key: 'remMin' },
  { code: 'l', key: 'lightMin' },
  { code: 'w', key: 'awakeMin' },
] as const

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const times = (n: number) => (n === 1 ? 'Once' : n === 2 ? 'Twice' : `${n} times`)

export function SleepScreen() {
  const date = useHealthDate()
  const view = useHealth(date, true)
  const [focus, setFocus] = useState<StageCode | null>(null)
  const s = view.scores
  const sl = s?.sleep
  const night = sl?.night
  const row = view.days.find((d) => d.date === date)
  const facts = useMemo(() => nightFacts(row), [row])
  const usual = useMemo(() => usualNight(view.days, date), [view.days, date])
  const sentence = nightSentence(row, facts, usual)
  const stages = sl?.stages
  const total = stages ? STAGE_KEYS.reduce((a, g) => a + stages[g.key], 0) : 0

  const hoursPct = sl?.performance?.hoursVsNeedPct ?? null
  const consistency = sl?.regularity ? sl.regularity.display : null
  const efficiency = sl?.efficiencyPct ?? null
  const restorative = facts?.restorativePct ?? null
  const plan = s?.planner.plans[0]
  const chips: Chip[] = [
    ...(plan ? [{ label: `Bed by ${plan.bedtime}` }] : []),
    ...(sl && sl.debtMin > 0 ? [{ label: `Sleep debt ${hm(sl.debtMin)}` }] : []),
  ]

  return (
    <HealthPage title="Sleep" date={date} view={view}>
      {s && sl && (
        <>
          <div className="flex flex-col items-center gap-2.5">
            <SleepDial scores={s} date={date} size="lg" />
            {night && (
              <p className="tabular text-[15px] text-muted">
                <span className="figure mr-1 text-[24px] text-fg">{hm(night.asleepMin)}</span> asleep · you need {hm(sl.needHours * 60)}
              </p>
            )}
          </div>

          {night ? (
            <>
              <KpiPanel label="Sleep factors" foot={<RatingFoot />}>
                <KpiRow label="Hours vs needed" value={hoursPct == null ? '–' : `${Math.round(hoursPct)}%`} usual={`${hm(night.asleepMin)} of ${hm(sl.needHours * 60)}`} rating={rate('hoursVsNeed', hoursPct)} />
                <KpiRow label="Consistency" value={consistency == null ? '–' : String(Math.round(consistency))} usual={consistency == null ? 'needs a few more nights' : 'regularity index'} rating={rate('consistency', consistency)} />
                <KpiRow label="Efficiency" value={efficiency == null ? '–' : `${Math.round(efficiency)}%`} usual="asleep while in bed" rating={rate('efficiency', efficiency)} />
                <KpiRow
                  label="Restorative"
                  value={restorative == null ? '–' : `${Math.round(restorative)}%`}
                  usual={facts?.restorativeMin != null ? `deep + REM, ${hm(facts.restorativeMin)}` : 'not staged'}
                  rating={rate('restorative', restorative)}
                />
              </KpiPanel>
              <CoachCard chips={chips}>
                {sentence ?? 'Last night is in.'}
                {plan && ` Bed by ${plan.bedtime} tonight to wake fully recovered.`}
              </CoachCard>
            </>
          ) : (
            <Needs>No sleep was recorded for this night. Wear your Fitbit to sleep tonight.</Needs>
          )}

          {night && (
            <section aria-label="Last night">
              <h2 className="serif mb-2 text-[22px]">Last night</h2>
              {row?.sleep_timeline && <NightTimeline day={row} timeline={row.sleep_timeline} sentence={null} focus={focus} />}
              {stages && total > 0 ? (
                <ul aria-label="Stages" className={`${card} mt-2 grid grid-cols-2 gap-1.5 !p-2.5`}>
                  {STAGE_KEYS.map((g) => {
                    const mins = stages[g.key]
                    const on = focus === g.code
                    const pct = Math.round((mins / total) * 100)
                    return (
                      <li key={g.code} className="min-w-0">
                        <button
                          className={`press flex w-full flex-col items-start gap-0.5 rounded-xl px-2 py-1.5 text-left ${on ? 'bg-surface-2' : ''}`}
                          aria-pressed={on}
                          aria-label={`${STAGE[g.code].name}: ${hm(mins)}, ${pct}% of the night. Show in the night`}
                          onClick={() => setFocus(on ? null : g.code)}
                        >
                          <span className="flex items-center gap-1.5 text-[13px] whitespace-nowrap text-muted">
                            <span aria-hidden className="size-2 shrink-0 rounded-[2px]" style={{ background: STAGE[g.code].color }} />
                            {STAGE[g.code].name}
                            <span className="tabular">· {pct}%</span>
                          </span>
                          <span className="figure text-[24px] leading-[1.05] whitespace-nowrap">
                            <Figure text={hm(mins)} />
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="mt-2 text-[15px] text-muted">Fitbit did not stage this night.</p>
              )}
            </section>
          )}

          {night && (
            <details className={`${card} group`}>
              <summary className="press flex min-h-12 cursor-pointer list-none items-center justify-between [&::-webkit-details-marker]:hidden">
                <span className="eyebrow !text-fg">More detail</span>
                <ChevronRight className="size-4 text-muted transition-transform group-open:rotate-90" />
              </summary>
              <div className="pb-1">
                {facts && (
                  <>
                    <Row label="Fell asleep in" value={facts.fellAsleepMin != null ? `${Math.round(facts.fellAsleepMin)} min` : '–'} sub={usual.fellAsleepMin != null ? `Usual ${Math.round(usual.fellAsleepMin)} min` : undefined} />
                    <Row label="Wake-ups" value={String(facts.wakeUps)} sub={facts.stirs ? `Plus ${plural(facts.stirs, 'brief stir')}` : 'No brief stirs'} />
                    <Row
                      label="Sleep cycles"
                      value={facts.cycles != null ? String(facts.cycles) : '–'}
                      sub={usual.cycles ? `Usual ${usual.cycles[0] === usual.cycles[1] ? usual.cycles[0] : `${usual.cycles[0]} to ${usual.cycles[1]}`}` : undefined}
                    />
                  </>
                )}
                {night.inBedMin != null && <Row label="Time in bed" value={hm(night.inBedMin)} sub="From lying down to getting up" />}
                {facts && (
                  <Row
                    label="Out of bed"
                    value={facts.outOfBed ? hm(facts.outOfBed.minutes) : 'None'}
                    sub={facts.outOfBed ? `${times(facts.outOfBed.count)}, ${facts.outOfBed.count === 1 ? 'at' : 'first at'} ${nightClock(row, facts.outOfBed.firstAt) ?? ''}` : 'In bed all night'}
                  />
                )}
                <Row label="Sleep debt" value={hm(sl.debtMin)} sub="Short of your need over the last week" />
                {s.planner.plans.length > 0 && (
                  <section aria-label="Tonight" className="mt-3 border-t border-line pt-3">
                    <h3 className="eyebrow">Tonight</h3>
                    {s.planner.plans.map((p, i) => (
                      <Row
                        key={p.share}
                        label={
                          <span className="flex items-center gap-2">
                            {i === 0 && <span aria-hidden className="size-2 shrink-0 rounded-full bg-beat" />}
                            In bed by {p.bedtime}
                          </span>
                        }
                        value={`${Math.round(p.share * 100)}%`}
                        sub={`${i === 0 ? 'Recommended · ' : ''}${hm(p.sleepMin)} asleep`}
                      />
                    ))}
                    {s.planner.wakeMin != null && <p className="mt-2 text-[13px] text-muted">For waking around {clockLabel(s.planner.wakeMin)}.</p>}
                  </section>
                )}
              </div>
            </details>
          )}

          <Trend domain={[50, 100]} ticks={[50, 75, 100]} title="Sleep, 30 days" points={view.trend.map((p) => ({ date: p.date, value: p.sleep }))} color="var(--sleep)" format={(v) => `${Math.round(v)}%`} />
        </>
      )}
    </HealthPage>
  )
}
