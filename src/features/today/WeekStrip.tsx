import { shortDate, toLocalDate, type LocalDate } from '../../domain/dates'
import type { DayStatus } from '../../domain/streak'
import { mondayOf, weekOf } from './rhythm'

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

export function WeekStrip({
  date,
  trained,
  statuses,
  streak,
  onPick,
}: {
  date: LocalDate
  trained: Set<string>
  statuses: Map<LocalDate, DayStatus>
  streak?: { current: number; longest: number }
  onPick: (d: LocalDate) => void
}) {
  const today = toLocalDate()
  const days = weekOf(mondayOf(date))
  const viewingNow = mondayOf(date) === mondayOf(today)
  // The chip already says the run; this line adds only the next step, or which week this is.
  const line = !viewingNow ? `Week of ${shortDate(days[0]!)}` : streak && streak.current === 0 ? 'Train or rest today to start a streak' : null

  return (
    <section aria-label="Training week">
      {line && <p className="tabular mb-2 text-[13px] text-muted">{line}</p>}
      <div className="grid grid-cols-7">
        {days.map((d, i) => {
          const done = trained.has(d)
          const status = statuses.get(d)
          const selected = d === date
          const isToday = d === today
          return (
            <button
              key={d}
              type="button"
              onClick={() => onPick(d)}
              aria-current={isToday ? 'date' : undefined}
              aria-pressed={selected}
              aria-label={`${LETTERS[i]}, ${shortDate(d)}${done ? ', trained' : status === 'rest' ? ', rest day' : status === 'freeze' ? ', freeze' : ''}`}
              className="press flex flex-col items-center gap-1 rounded-lg py-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <span className={`text-[11px] font-semibold ${isToday ? 'text-fg' : 'text-muted'}`}>{LETTERS[i]}</span>
              <span
                className={`tabular relative grid size-8 place-items-center rounded-[10px] text-[13px] font-semibold ${
                  done ? 'bg-accent text-accent-fg' : status === 'rest' ? 'border border-dashed border-muted text-muted' : 'text-muted'
                } ${isToday ? 'outline-2 outline-offset-2 outline-fg' : selected ? 'outline-2 outline-offset-2 outline-fg/50' : ''}`}
              >
                {Number(d.slice(-2))}
                {status === 'freeze' && !done && <span className="absolute bottom-1 h-0.5 w-2.5 rounded-sm bg-muted" />}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
