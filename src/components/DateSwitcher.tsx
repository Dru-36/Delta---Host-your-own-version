import { addDays, parseLocalDate, toLocalDate, type LocalDate } from '../domain/dates'
import { ChevronLeft, ChevronRight } from './icons'

function label(date: LocalDate) {
  const today = toLocalDate()
  if (date === today) return 'Today'
  if (date === addDays(today, -1)) return 'Yesterday'
  return parseLocalDate(date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
}

export function DateSwitcher({ date, onChange }: { date: LocalDate; onChange: (d: LocalDate) => void }) {
  const isToday = date === toLocalDate()
  return (
    <div className="flex min-w-0 items-center">
      <button className="press grid size-11 shrink-0 place-items-center text-accent" aria-label="Previous day" onClick={() => onChange(addDays(date, -1))}>
        <ChevronLeft />
      </button>
      <label className="relative min-w-0 px-1 text-center">
        <span className="text-[22px] font-bold tracking-[-0.022em]">{label(date)}</span>
        <input
          type="date"
          className="absolute inset-0 opacity-0"
          value={date}
          max={toLocalDate()}
          onChange={(e) => e.target.value && onChange(e.target.value)}
        />
      </label>
      <button
        className="press grid size-11 shrink-0 place-items-center text-accent disabled:opacity-30"
        aria-label="Next day"
        disabled={isToday}
        onClick={() => onChange(addDays(date, 1))}
      >
        <ChevronRight />
      </button>
    </div>
  )
}
