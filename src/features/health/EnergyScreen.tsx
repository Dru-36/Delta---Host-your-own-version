import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import { addDays, parseLocalDate, toLocalDate } from '../../domain/dates'
import { formatDate } from '../workout/format'
import { trendSeries } from '../../domain/body/maintenance'
import { energyWeek, weekCheckSentence, type EnergyDay } from '../../domain/health/energy'
import { loadWeighIns } from '../body/ops'
import { balanceWords, energyMode, kcalText, sideScale, weekLayout, workoutKcalByDate, type EnergyMode } from './energyView'
import { HealthPage, Needs, useHealth, useHealthDate } from './HealthPage'
import { useFitbitWorkouts } from './queries'
import { useHealthStatus } from './useHealth'

const CAPS = 'eyebrow'

/** Meals run through cobalt tints, lightest last; burned runs through neutrals. */
const EATEN = ['var(--accent)', 'color-mix(in srgb, var(--accent) 76%, transparent)', 'color-mix(in srgb, var(--accent) 58%, transparent)', 'color-mix(in srgb, var(--accent) 42%, transparent)']
const BURNED = { resting: 'color-mix(in srgb, var(--fg) 20%, transparent)', workouts: 'var(--fg)', other: 'color-mix(in srgb, var(--fg) 45%, transparent)' }

interface Part {
  name: string
  kcal: number
  color: string
}

function eatenParts(d: EnergyDay): Part[] {
  const m = d.meals
  if (!m) return [{ name: 'Logged', kcal: d.eaten ?? 0, color: EATEN[0]! }]
  return [
    { name: 'Breakfast', kcal: m.breakfast },
    { name: 'Lunch', kcal: m.lunch },
    { name: 'Dinner', kcal: m.dinner },
    { name: 'Snacks', kcal: m.snacks },
  ]
    .filter((p) => p.kcal > 0)
    .map((p, i) => ({ ...p, color: EATEN[i % EATEN.length]! }))
}

function burnedParts(d: EnergyDay): Part[] {
  const b = d.burnedParts
  if (!b) return [{ name: 'Total', kcal: d.burned ?? 0, color: BURNED.workouts }]
  return [
    { name: 'Resting', kcal: b.resting, color: BURNED.resting },
    { name: 'Workouts', kcal: b.workouts, color: BURNED.workouts },
    { name: 'Other movement', kcal: b.other, color: BURNED.other },
  ].filter((p) => p.kcal > 0)
}

/** One side of the day: its total, a segmented bar on the shared scale, and a legend with the numbers. */
function Side({ label, total, parts, scale }: { label: string; total: number; parts: Part[]; scale: number }) {
  return (
    <div className="pt-1.5 pb-2.5">
      <div className="flex items-baseline justify-between">
        <h3 className={CAPS}>{label}</h3>
        <span className="tabular">
          <span className="figure text-[24px]">{kcalText(total)}</span>
          <span className="text-[13px] text-muted"> kcal</span>
        </span>
      </div>
      <div aria-hidden="true" className="mt-2 flex h-3 gap-0.5 overflow-hidden rounded-md" style={{ width: `${Math.min(100, (total / scale) * 100)}%` }}>
        {parts.map((p) => (
          <span key={p.name} className="h-full" style={{ flex: p.kcal, background: p.color }} />
        ))}
      </div>
      <ul className="tabular mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px] text-muted">
        {parts.map((p) => (
          <li key={p.name} className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2 rounded-[2px]" style={{ background: p.color }} />
            {p.name} <b className="font-semibold text-fg">{kcalText(p.kcal)}</b>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Why a side has nothing: the food log isn't allowed, or it is but holds nothing. */
function Missing({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="py-2">
      <h3 className={CAPS}>{label}</h3>
      <p className="mt-1.5 text-[15px] text-muted">{children}</p>
    </div>
  )
}

const longDay = (date: string) => formatDate(parseLocalDate(date), { long: true })

const CHART_H = 150

export function EnergyScreen() {
  const date = useHealthDate()
  const today = toLocalDate()
  const [, setParams] = useSearchParams()
  const status = useHealthStatus()
  const view = useHealth(date)
  // The week stays put while you tap through it, and only slides when you step back past its start.
  const end = date < addDays(today, -6) ? date : today
  const workouts = useFitbitWorkouts(addDays(end, -6))
  const trend = useLiveQuery(async () => trendSeries(await loadWeighIns(), today), [today])

  const week = useMemo(
    () => (view.loading || !workouts || !trend ? null : energyWeek(view.days, end, workoutKcalByDate(workouts), trend, today)),
    [view.loading, view.days, workouts, trend, end, today],
  )
  const day = week?.days.find((d) => d.date === date)
  const mode: EnergyMode = day ? energyMode(day, status?.food) : 'none'
  const pick = (d: string) => setParams(d === today ? {} : { date: d }, { replace: true })
  const sentence = week ? weekCheckSentence(week.check) : null
  const anyWeek = !!week?.days.some((d) => d.balance != null || d.burned != null || d.eaten != null)

  const sideMax = week ? sideScale(week.days) : 1
  const { zero: ZERO, px } = week ? weekLayout(week.days, CHART_H) : { zero: 50, px: 0.05 }
  const avg = week?.avgBalance != null ? balanceWords(week.avgBalance) : null

  return (
    <HealthPage title="Energy" date={date} view={view}>
      {week && day && (
        <>
          {mode === 'none' ? (
            <Needs>No energy data for this day yet.</Needs>
          ) : (
            <>
              <section aria-label="Balance" className="py-1 text-center">
                {day.balance != null ? (
                  <>
                    <p className={`figure text-[80px] leading-none ${day.balance < 0 ? 'text-beat' : day.balance > 0 ? 'text-warn' : ''}`}>{balanceWords(day.balance).word === 'even' ? '0' : balanceWords(day.balance).n}</p>
                    <p className="mt-1.5 text-[17px] text-muted">
                      {balanceWords(day.balance).word === 'even'
                        ? `kcal eaten, even with what you burned${day.partial ? ' so far' : ''}`
                        : `kcal ${balanceWords(day.balance).word} what you burned${day.partial ? ' so far' : ''}`}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="figure text-[80px] leading-none">{kcalText(day.burned ?? day.eaten ?? 0)}</p>
                    <p className="mt-1.5 text-[17px] text-muted">{day.burned != null ? `kcal burned${day.partial ? ' so far' : ''}` : 'kcal eaten, no burned data yet'}</p>
                  </>
                )}
              </section>

              <section aria-label="Eaten and burned" className="card">
                {day.eaten != null ? (
                  <Side label="Eaten" total={day.eaten} parts={eatenParts(day)} scale={sideMax} />
                ) : mode === 'food-off' ? (
                  <Missing label="Eaten">
                    <Link to="/settings" className="press inline-flex min-h-11 items-center underline decoration-line underline-offset-4">
                      Allow your food log in Settings
                    </Link>
                  </Missing>
                ) : (
                  <Missing label="Eaten">{mode === 'pending' ? 'Checking your food log…' : 'Nothing logged in Fitbit yet'}</Missing>
                )}
                {day.burned != null ? (
                  <Side label={day.partial ? 'Burned so far' : 'Burned'} total={day.burned} parts={burnedParts(day)} scale={sideMax} />
                ) : (
                  <Missing label="Burned">Fitbit has no calories for this day yet.</Missing>
                )}
                <p className="text-[13px] text-muted">{day.partial ? 'Today keeps counting until midnight.' : 'Bars share one scale, so the longer one is the bigger side.'}</p>
              </section>

              {day.macros && day.eaten != null && day.eaten > 0 && (
                <section aria-label="Macros" className="grid grid-cols-3 gap-3">
                  {(
                    [
                      ['Protein', day.macros.protein, 4],
                      ['Carbs', day.macros.carb, 4],
                      ['Fat', day.macros.fat, 9],
                    ] as const
                  ).map(([label, g, perG]) => (
                    <div key={label} className="well">
                      <h3 className="eyebrow">{label}</h3>
                      <p className="tabular mt-0.5">
                        <span className="figure text-[30px]">{g != null ? Math.round(g) : '–'}</span>
                        <span className="text-[13px] text-muted"> g</span>
                      </p>
                      <p className="tabular text-[13px] text-muted">{g != null ? `${Math.round(((g * perG) / day.eaten!) * 100)}% of kcal` : ' '}</p>
                    </div>
                  ))}
                </section>
              )}
            </>
          )}

          {anyWeek && (
            <section aria-label="Last 7 days" className="card">
              <div className="flex items-baseline justify-between">
                <h2 className={CAPS}>Last 7 days</h2>
                {avg && (
                  <span className="tabular text-[15px] text-muted">
                    Avg {avg.word === 'even' ? 'even' : `${avg.n} ${avg.word}`}
                  </span>
                )}
              </div>
              <div className="relative mt-3.5 h-[150px]">
                <span aria-hidden="true" className="absolute inset-x-0 h-px bg-muted" style={{ top: ZERO }} />
                <div className="absolute inset-0 grid grid-cols-7 gap-2">
                  {week.days.map((d) => {
                    const on = d.date === date
                    const b = d.balance
                    const h = b == null ? 0 : Math.max(3, Math.abs(b) * px)
                    const w = balanceWords(b ?? 0)
                    const label = `${longDay(d.date)}: ${b == null ? (d.burned != null ? 'no food logged' : 'no data') : w.word === 'even' ? 'even' : `${w.n} ${w.word}`}`
                    return (
                      <button
                        key={d.date}
                        type="button"
                        aria-pressed={on}
                        aria-label={label}
                        onClick={() => pick(d.date)}
                        className="press relative h-[150px]"
                      >
                        {b != null && (
                          <span
                            aria-hidden="true"
                            className={`absolute inset-x-1.5 rounded-md transition-opacity duration-150 motion-reduce:transition-none ${on ? '' : 'opacity-[0.55]'}`}
                            style={{ top: b < 0 ? ZERO : ZERO - h, height: h, background: b < 0 ? 'var(--beat)' : 'var(--warn)' }}
                          />
                        )}
                        <span aria-hidden="true" className={`absolute inset-x-0 bottom-0 text-[13px] ${on ? 'font-semibold text-fg' : 'text-muted'}`}>
                          {parseLocalDate(d.date).toLocaleDateString(undefined, { weekday: 'narrow' })}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
              {sentence && <p className="serif mt-3 border-t border-line pt-3 text-[16px] leading-[1.4] italic">{sentence}</p>}
            </section>
          )}

          <p className="text-[13px] leading-normal text-muted">
            Eaten is what you logged in the Fitbit app. Burned is Fitbit’s estimate: resting from your body, active from movement and heart rate. A day isn’t final until it ends.
          </p>
        </>
      )}
    </HealthPage>
  )
}
