import type { ReactNode } from 'react'
import { card } from '../../components/ui'
import type { Rating, Trend } from '../../domain/health/usual'

/**
 * The detail screens' KPI panel, after WHOOP: one row per figure, label left, today's value right with an
 * arrow against your usual, and the usual underneath. One footnote explains every row.
 */
export function KpiPanel({ label, children, foot }: { label: string; children: ReactNode; foot: ReactNode }) {
  return (
    <section aria-label={label} className={`${card} !pt-1 !pb-3`}>
      <ul>{children}</ul>
      <p className="mt-1.5 flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-[13px] text-muted">{foot}</p>
    </section>
  )
}

const ARROW: Record<Trend, string> = { up: '▲', down: '▼', level: '' }

/**
 * `better` says which way is good: an arrow that way is beat (better), the other way warn (worse); `null` keeps
 * the arrow neutral (breathing, skin temperature).
 */
export function KpiRow({
  label,
  value,
  unit,
  usual,
  trend,
  better = 'up',
  rating,
}: {
  label: string
  value: string
  unit?: string
  usual: string | null
  trend?: Trend | null
  better?: 'up' | 'down' | null
  rating?: Rating | null
}) {
  const tone = !trend || trend === 'level' || better == null ? 'text-muted' : trend === better ? 'text-beat' : 'text-warn'
  return (
    <li className="flex min-h-[58px] items-center gap-3 border-b border-line py-1.5 last:border-0">
      <span className="eyebrow min-w-0 flex-1 !text-fg">{label}</span>
      {rating !== undefined && <RatingBar rating={rating} />}
      <span className="shrink-0 text-right">
        <span className="flex items-baseline justify-end gap-1">
          <span className="figure text-[26px] whitespace-nowrap">
            {value}
            {unit && <span className="ml-0.5 text-[15px] text-muted">{unit}</span>}
          </span>
          {trend && trend !== 'level' && (
            <span className={`text-[10px] ${tone}`} aria-label={trend === 'up' ? 'above your usual' : 'below your usual'}>
              {ARROW[trend]}
            </span>
          )}
        </span>
        {usual && <span className="tabular block text-[13px] text-muted">{usual}</span>}
      </span>
    </li>
  )
}

const STEP: Rating[] = ['low', 'sufficient', 'optimal']
const STEP_COLOR: Record<Rating, string> = { low: 'bg-warn', sufficient: 'bg-muted', optimal: 'bg-beat' }
export const RATING_LABEL: Record<Rating, string> = { low: 'Low', sufficient: 'Sufficient', optimal: 'Optimal' }

/** Three short segments; the one that applies is lit. */
export function RatingBar({ rating }: { rating: Rating | null }) {
  return (
    <span className="flex w-[66px] shrink-0 gap-[3px]" role="img" aria-label={rating ? RATING_LABEL[rating] : 'Not rated'}>
      {STEP.map((s) => (
        <span key={s} className={`h-[5px] flex-1 rounded-[2px] ${s === rating ? STEP_COLOR[s] : 'bg-surface-2'}`} />
      ))}
    </span>
  )
}

/** The footnote for panels that compare with your usual. */
export function UsualFoot() {
  return (
    <>
      <span aria-hidden>
        <span className="text-beat">▲</span>
        <span className="text-warn">▼</span>
      </span>
      Today · your usual (30-day) below
    </>
  )
}

/** The footnote for the sleep ratings. */
export function RatingFoot() {
  return (
    <span className="flex gap-3">
      {STEP.map((s) => (
        <span key={s} className="flex items-center gap-1.5">
          <span aria-hidden className={`size-2 rounded-[2px] ${STEP_COLOR[s]}`} />
          {RATING_LABEL[s]}
        </span>
      ))}
    </span>
  )
}

export interface Chip {
  arrow?: Trend
  good?: boolean
  label: string
}

/** The screen's one interpreting sentence, with optional chips naming what drove it. */
export function CoachCard({ children, chips = [] }: { children: ReactNode; chips?: Chip[] }) {
  return (
    <section aria-label="Coach" className={`${card} border-l-4 border-l-accent`}>
      <p className="eyebrow">Coach</p>
      <p className="mt-1.5 text-[17px] leading-[1.35] font-semibold">{children}</p>
      {chips.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <li key={c.label} className="flex h-7 items-center gap-1.5 rounded-lg bg-surface-2 px-2.5 text-[13px] font-semibold">
              {c.arrow && c.arrow !== 'level' && (
                <span aria-hidden className={c.good == null ? 'text-muted' : c.good ? 'text-beat' : 'text-warn'}>
                  {ARROW[c.arrow]}
                </span>
              )}
              {c.label}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
