import { useMemo } from 'react'
import { Link } from 'react-router'
import { card } from '../../components/ui'
import { toLocalDate, type LocalDate } from '../../domain/dates'
import { energyDay } from '../../domain/health/energy'
import { balanceWords, energyMode, energySpoken, kcalText, workoutKcalByDate } from './energyView'
import { healthPath } from './format'
import { useFitbitWorkouts, useHealthDays } from './queries'
import { useHealthStatus } from './useHealth'

/**
 * Today, above Weight: eaten against burned so far and how far under or over, on one shared scale.
 * The whole card opens the Energy screen for the day. Nothing to say, nothing shown.
 */
export function EnergyCard({ date }: { date: LocalDate }) {
  const today = toLocalDate()
  const status = useHealthStatus()
  const days = useHealthDays(date)
  const workouts = useFitbitWorkouts(date)
  const day = useMemo(() => {
    if (!days || !workouts) return null
    return energyDay(days.find((d) => d.date === date), date, workoutKcalByDate(workouts.filter((w) => w.date === date))[date] ?? 0, today)
  }, [days, workouts, date, today])
  if (!day || date > today) return null
  const mode = energyMode(day, status?.food)
  if (mode === 'none') return null

  const bal = day.balance != null ? balanceWords(day.balance) : null
  const foot = date === today ? 'Burned so far today' : null
  const sums = [day.eaten != null && `${kcalText(day.eaten)} in`, day.burned != null && mode !== 'eaten-only' && `${kcalText(day.burned)} out`].filter(Boolean).join(' · ')

  return (
    <Link to={healthPath('energy', date)} aria-label={energySpoken(day, mode)} className={`${card} press flex min-h-11 flex-col gap-1`}>
      <span className="eyebrow">Energy</span>
      {bal ? (
        <span className="figure text-[36px]">
          <span className={bal.word === 'under' ? 'text-beat' : undefined}>{bal.n}</span>{' '}
          <span className={`font-sans text-[13px] ${bal.word === 'under' ? 'text-beat' : 'text-muted'}`}>{bal.word}</span>
        </span>
      ) : (
        (mode === 'food-off' || mode === 'pending') && (
          <span className="tabular text-[13px] text-muted">
            Burned <b className="figure text-[36px] font-normal text-fg">{kcalText(day.burned!)}</b>
            {day.partial ? ' so far' : ''}
          </span>
        )
      )}
      {mode === 'food-off' && <span className="text-[13px] text-muted">Allow your food log in Settings</span>}
      {mode === 'no-log' && <span className="text-[13px] text-muted">Nothing logged in Fitbit yet</span>}
      {mode !== 'food-off' && mode !== 'pending' && sums && <span className="tabular text-[13px] text-muted">{sums}</span>}
      {foot && <span className="text-[13px] leading-snug text-muted">{foot}</span>}
    </Link>
  )
}
