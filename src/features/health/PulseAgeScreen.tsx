import { useMemo, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { PageHeader, Stepper } from '../../components/PageHeader'
import { Sheet } from '../../components/Sheet'
import { Bone, useShowSkeleton } from '../../components/Skeleton'
import { BulbIcon, ChevronLeft, ChevronRight, InfoIcon } from '../../components/icons'
import { btn, card, well } from '../../components/ui'
import { addDays, toLocalDate, type LocalDate } from '../../domain/dates'
import { mondayOfDate, paceOfAging, PULSE_AGE, weeklyPulseAge, type PulseAgeWeek, type Sex } from '../../domain/health'
import { deltaWords, driverName, driverValue, driverYears, paceLabel, paceSentence, paceText, weekLabel } from './pulseAgeFormat'
import { useHealthInputs } from './useHealth'

const NOTE = 'An estimate from your own signals against people your age, not a medical test.'

/** The newest week on the screen: the last one that has ended (Pulse Age updates on Mondays). */
const latestMonday = (today: LocalDate) => addDays(mondayOfDate(today), -7)

/** The week from ?week=YYYY-MM-DD (its Monday), else the latest; never past the latest. */
function useWeek(today: LocalDate) {
  const [params, setParams] = useSearchParams()
  const latest = latestMonday(today)
  const q = params.get('week')
  const monday = q && /^\d{4}-\d{2}-\d{2}$/.test(q) && q <= latest ? mondayOfDate(q) : latest
  const shift = (delta: number) => {
    const next = addDays(monday, 7 * delta)
    if (next > latest) return
    // Replaces the entry, so Back returns to where you came from.
    setParams(next === latest ? {} : { week: next }, { replace: true })
  }
  return { monday, latest, shift }
}

export function PulseAgeScreen() {
  const today = toLocalDate()
  const { monday, latest, shift } = useWeek(today)
  const inputs = useHealthInputs()
  const slow = useShowSkeleton(!inputs)
  const [info, setInfo] = useState(false)

  const view = useMemo(() => {
    if (!inputs) return null
    // The chosen week and the five before it: enough for the pace of aging.
    const weeks = weeklyPulseAge(inputs.days, monday, today, inputs.profile, inputs.context, PULSE_AGE.paceWeeks - 1)
    return { week: weeks[weeks.length - 1]!, pace: paceOfAging(weeks) }
  }, [inputs, monday, today])

  const p = inputs?.profile
  const who = p && (p.sex === 'male' || p.sex === 'female') && view?.week.result.status === 'ok' ? { age: view.week.result.age, sex: p.sex as Sex } : undefined
  const profileMissing = !!p && (!p.date_of_birth || (p.sex !== 'male' && p.sex !== 'female'))

  return (
    <div className="flex flex-col gap-[18px] pb-6">
      <PageHeader title="Pulse Age" size="display" subtitle={monday === latest ? 'Next update Monday' : 'As it stood that Sunday'} />
      <div className="-mt-2 flex items-center justify-between">
        <Stepper label={weekLabel(monday)} groupLabel="Week" prevLabel="Previous week" nextLabel="Next week" onPrev={() => shift(-1)} onNext={() => shift(1)} canNext={monday < latest} />
        <button className={btn.icon} aria-label="How Pulse Age works" onClick={() => setInfo(true)}>
          <InfoIcon />
        </button>
      </div>

      {!view ? (
        slow && (
          <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-[18px]">
            <Bone className="mx-auto block aspect-square w-full max-w-[240px] rounded-full" />
            <Bone className="block h-32 w-full rounded-2xl" />
          </div>
        )
      ) : (
        <WeekView week={view.week} pace={view.pace} who={who} profileMissing={profileMissing} />
      )}

      <p className="text-[13px] text-muted">{NOTE}</p>

      <Sheet open={info} onClose={() => setInfo(false)} title="About Pulse Age">
        <div className="flex flex-col gap-3 px-5 pt-1 pb-6 text-[17px]">
          <p>Pulse Age weighs your VO₂ max, resting heart rate, steps, sleep and time in heart-rate zones by how strongly each tracks long-term health in large studies, and adds up the effects in years.</p>
          <p>It uses the last six months of your data and updates once a week, on Monday.</p>
          <p>Pace of aging is how fast your Pulse Age moved over the last 6 weeks for each calendar year: 1.0× is in step with the calendar, below 1.0× is slower.</p>
          <p className="text-muted">{NOTE.replace('An estimate', 'Both are an estimate')}</p>
        </div>
      </Sheet>
    </div>
  )
}

function WeekView({ week, pace, who, profileMissing }: { week: PulseAgeWeek; pace: ReturnType<typeof paceOfAging>; who?: { age: number; sex: Sex }; profileMissing: boolean }) {
  const r = week.result
  const ok = r.status === 'ok'
  return (
    <>
      <PulseOrb result={r} />

      {r.status === 'needs-vo2max' && (
        <Note title="Needs a VO₂ max">Fitbit estimates it from outdoor runs or walks with GPS, so go for one with your watch and phone.</Note>
      )}
      {(r.status === 'needs-profile' || (r.status === 'needs-vo2max' && profileMissing)) && (
        <Link to="/settings" className={`${card} press flex min-h-14 items-center gap-3`}>
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-semibold">Add your sex and date of birth</span>
            <span className="block text-[15px] text-muted">Pulse Age compares you with people your age. Settings › Profile</span>
          </span>
          <ChevronRight className="shrink-0 text-muted" />
        </Link>
      )}
      {r.status === 'insufficient-data' && (
        <Note title="Needs more signals">
          Pulse Age needs {r.needed} signals and has {r.terms} so far. Wear your Fitbit day and night so steps, sleep and heart-rate zones come in.
        </Note>
      )}
      {week.calibrating && (ok || r.status === 'insufficient-data') && (
        <section aria-label="Pulse Age is calibrating" className={well}>
          <h2 className="flex items-center gap-2.5 text-[17px] font-semibold">
            <BulbIcon className="shrink-0" />
            Still calibrating
          </h2>
          <p className="mt-2 text-[15px]">
            Pulse Age uses {PULSE_AGE.calibrationDays} days of your signals, and you have <span className="tabular">{week.dataDays}</span>.
            {ok && ' Expect it to move week to week until it settles.'}
          </p>
        </section>
      )}

      {pace ? <PaceRuler pace={pace.pace} display={pace.display} /> : ok && (
        <section aria-label="Pace of aging">
          <h2 className="eyebrow">Pace of aging</h2>
          <p className="mt-2 text-[15px] text-muted">Needs 3 weeks of Pulse Age.</p>
        </section>
      )}

      {week.contributions.length > 0 && (
        <section aria-label="What moves it">
          <h2 className="eyebrow mb-2">What moves it</h2>
          {!ok && <p className="text-[13px] text-muted">The signals Pulse Age can read so far, in years.</p>}
          <ul>
            {week.contributions.map((c) => (
              <li key={c.key} className="flex min-h-[54px] items-center justify-between gap-3 border-b border-line py-1.5 last:border-0">
                <span className="min-w-0">
                  <span className="flex items-center gap-2 text-[15px]">
                    {driverName(c)}
                    {c.key === 'vo2max' && week.vo2maxEstimated && (
                      <span className="rounded-lg bg-surface-2 px-2 py-0.5 text-[11px] font-semibold tracking-[0.1em] text-muted">ESTIMATE</span>
                    )}
                  </span>
                  <span className="tabular block text-[13px] text-muted">{driverValue(c, who, c.key === 'vo2max' && week.vo2maxEstimated)}</span>
                </span>
                <span className={`figure shrink-0 text-[22px] ${c.years <= -0.05 ? 'text-beat' : c.years >= 0.05 ? 'text-warn' : 'text-muted'}`}>{driverYears(c.years)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {week.vo2maxEstimated && (
        <p className="text-[13px] leading-snug text-muted">
          Your Air has no GPS, so Google only measures VO₂ max after an outdoor run tracked with your phone. Until it does, Delta estimates it, and Pulse Age says so. A measured value replaces the estimate the day it arrives.
        </p>
      )}
    </>
  )
}

function Note({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={well}>
      <h2 className="text-[17px] font-semibold">{title}</h2>
      <p className="mt-1 text-[15px]">{children}</p>
    </section>
  )
}

/** A flat gauge: a track ring, an arc to your Pulse Age on a scale that also holds your calendar age (the ink tick), and the figure in the middle. */
function PulseOrb({ result }: { result: PulseAgeWeek['result'] }) {
  const ok = result.status === 'ok'
  const label = ok
    ? `Pulse Age ${result.pulseAge.toFixed(1)}, ${deltaWords(result.deltaYears).toLowerCase()}${deltaWords(result.deltaYears).startsWith('About') ? '' : ' than your age'} of ${Math.floor(result.age)}`
    : 'Pulse Age not available yet'
  const younger = ok && result.deltaYears < 0 && deltaWords(result.deltaYears) !== 'About your age'
  const R = 44
  const C = 2 * Math.PI * R
  const scale = ok ? Math.max(result.age, result.pulseAge) * 1.6 : 1
  const frac = ok ? Math.min(1, result.pulseAge / scale) : 0
  const tickDeg = ok ? (result.age / scale) * 360 : 0
  return (
    <div role="img" aria-label={label} className="relative mx-auto aspect-square w-full max-w-[240px]">
      <svg aria-hidden viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90">
        <circle cx="50" cy="50" r={R} fill="none" strokeWidth="6" stroke="var(--surface-2)" />
        {ok && <circle cx="50" cy="50" r={R} fill="none" strokeWidth="6" strokeLinecap="butt" stroke={younger ? 'var(--beat)' : 'var(--warn)'} strokeDasharray={`${frac * C} ${C}`} />}
        {ok && <line x1="50" y1="2" x2="50" y2="11" strokeWidth="1.5" stroke="var(--fg)" transform={`rotate(${tickDeg} 50 50)`} />}
      </svg>
      <div aria-hidden className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`figure text-[68px] leading-none ${ok ? '' : 'text-ghost'}`}>{ok ? result.pulseAge.toFixed(1) : '–'}</span>
        <span className="eyebrow mt-1">Years</span>
        {ok && <span className={`mt-1.5 text-[15px] font-semibold ${younger ? 'text-beat' : 'text-warn'}`}>{deltaWords(result.deltaYears)}</span>}
      </div>
    </div>
  )
}

/** An inset track from −1.0× to 3.0×, a hairline at 1.0× (the calendar) and an ink bar at your pace (a chevron at the edge when it is off the scale). */
function PaceRuler({ pace, display }: { pace: number; display: number }) {
  const span = PULSE_AGE.paceDisplayMax - PULSE_AGE.paceDisplayMin
  const f = (display - PULSE_AGE.paceDisplayMin) / span
  const one = (1 - PULSE_AGE.paceDisplayMin) / span
  const off = Math.abs(pace - display) > 0.05
  return (
    <section aria-label="Pace of aging">
      <div className="flex items-baseline justify-between">
        <h2 className="eyebrow">Pace of aging</h2>
        <span className="figure text-[30px]">{paceText(pace)}</span>
      </div>
      <div role="img" aria-label={paceLabel(pace)} className="relative mt-3 h-3.5 rounded-full bg-surface-2">
        <span aria-hidden className="absolute -inset-y-[3px] w-px bg-muted" style={{ left: `${one * 100}%` }} />
        {off ? (
          <span aria-hidden className="absolute top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full bg-fg text-bg" style={{ left: pace < display ? 0 : 'calc(100% - 24px)' }}>
            {pace < display ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />}
          </span>
        ) : (
          <span aria-hidden className="absolute -top-1.5 h-[26px] w-1.5 -translate-x-1/2 rounded-full bg-fg" style={{ left: `${f * 100}%` }} />
        )}
      </div>
      <div className="mt-2 flex justify-between text-[13px] text-muted" aria-hidden>
        <span>Slower</span>
        <span>1.0× is the calendar</span>
        <span>Faster</span>
      </div>
      <p className="mt-2.5 text-[15px] text-muted">{paceSentence(pace)}</p>
    </section>
  )
}
