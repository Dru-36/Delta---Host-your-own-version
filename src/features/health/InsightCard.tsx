import { useState } from 'react'
import { Link } from 'react-router'
import { CloseIcon } from '../../components/icons'
import { card } from '../../components/ui'
import type { LocalDate } from '../../domain/dates'
import type { HealthScores } from '../../domain/health'
import { DEBT_SHOWN_MIN, EVENING_HOUR, debtChange, tonightSentence, type DebtChange } from '../../domain/health/tonight'
import { mondayOf } from '../today/rhythm'
import { formatMinutes } from '../workout/format'
import { healthPath } from './format'
import { useHealth } from './useHealth'

export { EVENING_HOUR }

const key = (date: LocalDate) => `tracker:insight-dismissed:${date}`

function wasDismissed(date: LocalDate): boolean {
  try {
    return localStorage.getItem(key(date)) === '1'
  } catch {
    return false
  }
}

export interface Tonight {
  debtMin: number
  /** Bedtime for 100 % of tonight's need, and for 85 %. */
  bedtime: string
  bedtime85: string | null
}

export interface Insight {
  title: 'Today' | 'Tonight'
  text: string
  to: 'strain' | 'sleep'
  link: string
  /** The evening's sleep debt and bedtimes; only on the Tonight card. */
  tonight?: Tonight
}

/** What the card says: the coach line by day, tonight's bedtime and sleep debt from the evening. */
export function insightFor(s: HealthScores, hour: number): Insight {
  const bed = s.planner.plans[0]?.bedtime
  if (hour >= EVENING_HOUR && bed) {
    const reached = s.strain.value != null && s.strain.value >= s.strain.target.high
    const debtMin = s.sleep.debtMin
    return {
      title: 'Tonight',
      text: tonightSentence(bed, debtMin, reached),
      to: 'sleep',
      link: 'Sleep',
      tonight: { debtMin, bedtime: bed, bedtime85: s.planner.plans.find((p) => p.share === 0.85)?.bedtime ?? null },
    }
  }
  return { title: 'Today', text: s.coach, to: 'strain', link: 'Strain' }
}

function changeText(c: DebtChange): string {
  if (c.dir === 'same') return 'Same as Monday'
  return `${c.dir === 'up' ? 'Up' : 'Down'} ${formatMinutes(c.min)} since Monday`
}

/** Sleep debt and tonight's bedtimes, two wells under the sentence. */
function TonightWells({ t, change }: { t: Tonight; change: DebtChange | null }) {
  const owed = t.debtMin >= DEBT_SHOWN_MIN
  return (
    <div className="mt-3 mr-1 grid grid-cols-2 gap-2">
      <div className="rounded-xl bg-surface-2 px-3 py-2.5">
        <p className="eyebrow">Sleep debt</p>
        <p className="figure mt-0.5 text-[26px] leading-tight whitespace-nowrap">{owed ? formatMinutes(t.debtMin) : 'None'}</p>
        <p className="tabular mt-0.5 text-[13px] leading-snug text-muted">{owed ? change && changeText(change) : 'Fully paid back'}</p>
      </div>
      <div className="rounded-xl bg-surface-2 px-3 py-2.5">
        <p className="eyebrow">Bedtime</p>
        <p className="figure mt-0.5 text-[26px] leading-tight whitespace-nowrap">{t.bedtime}</p>
        {t.bedtime85 && <p className="tabular mt-0.5 text-[13px] leading-snug whitespace-nowrap text-muted">{t.bedtime85} for 85%</p>}
      </div>
    </div>
  )
}

/** One card for the coach line and tonight's plan. Today only; Dismiss hides it for that date. */
export function InsightCard({ date, scores }: { date: LocalDate; scores: HealthScores }) {
  const [hidden, setHidden] = useState(() => wasDismissed(date))
  // Monday morning's debt, for "Up 25 min since Monday". On a Monday there's nothing to compare.
  const monday = mondayOf(date)
  const mondayScores = useHealth(monday).scores
  if (hidden) return null
  const i = insightFor(scores, new Date().getHours())
  if (!i.text) return null
  const change = i.tonight && monday !== date ? debtChange(i.tonight.debtMin, mondayScores?.sleep.debtMin ?? null) : null
  const dismiss = () => {
    try {
      localStorage.setItem(key(date), '1')
    } catch {
      // Private mode: it hides until the next load.
    }
    setHidden(true)
  }
  return (
    <section aria-label={i.title === 'Tonight' ? 'Tonight' : 'Today’s advice'} className={`${card} border-l-4 border-l-accent py-4 pr-3`}>
      <div className="flex items-center justify-between">
        <h2 className="eyebrow">{i.title}</h2>
        <button type="button" aria-label="Dismiss" className="press -my-3 grid size-11 place-items-center text-muted" onClick={dismiss}>
          <CloseIcon className="size-4" />
        </button>
      </div>
      <p className="serif max-w-[320px] pr-2 text-[18px] leading-[1.35] italic">{i.text}</p>
      {i.tonight && <TonightWells t={i.tonight} change={change} />}
      <Link to={healthPath(i.to, date)} className="press -mb-3 mt-1 inline-flex min-h-11 items-center gap-2 eyebrow font-semibold text-accent!">
        {i.link}
        <svg width="18" height="12" viewBox="0 0 18 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M1 6h15M11 1l5 5-5 5" />
        </svg>
      </Link>
    </section>
  )
}
