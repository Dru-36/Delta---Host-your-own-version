import { Link } from 'react-router'
import { SyncIndicator } from '../../app/SyncIndicator'
import { ChevronLeft, ChevronRight, PersonIcon } from '../../components/icons'
import { formatDate } from '../workout/format'
import { addDays, parseLocalDate, toLocalDate, type LocalDate } from '../../domain/dates'

const arrow = 'press hit grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-surface text-fg disabled:opacity-35'

/** The date with its day pager, the streak and Settings. The page's h1 is the long date, for screen readers. */
export function TodayTopBar({
  date,
  onDate,
  streak,
}: {
  date: LocalDate
  onDate: (d: LocalDate) => void
  streak: { current: number; longest: number } | undefined
}) {
  const isToday = date === toLocalDate()
  const longDate = formatDate(parseLocalDate(date), { long: true })
  const weekday = parseLocalDate(date).toLocaleDateString('en-GB', { weekday: 'long' })
  const dayMonth = parseLocalDate(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
  return (
    <header className="flex items-center justify-between gap-2">
      <h1 className="sr-only">{longDate}</h1>
      <div className="flex min-w-0 items-center gap-2">
        <button type="button" className={arrow} aria-label="Previous day" onClick={() => onDate(addDays(date, -1))}>
          <ChevronLeft className="size-4" />
        </button>
        <div aria-hidden="true" className="min-w-0">
          <p className="eyebrow whitespace-nowrap">
            {isToday ? (
              <>
                Today · <span className="min-[380px]:hidden">{weekday.slice(0, 3)}</span>
                <span className="hidden min-[380px]:inline">{weekday}</span>
              </>
            ) : (
              weekday
            )}
          </p>
          <p className="serif mt-0.5 text-[clamp(22px,6.4vw,30px)] leading-[1.05] font-medium whitespace-nowrap">{dayMonth}</p>
        </div>
        <button type="button" className={arrow} aria-label="Next day" disabled={isToday} onClick={() => onDate(addDays(date, 1))}>
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="flex shrink-0 items-center gap-2.5">
        {streak && streak.current > 0 && (
          <span
            role="img"
            aria-label={`${streak.current}-day streak${streak.longest > streak.current ? `, best ${streak.longest}` : ''}`}
            className="figure flex h-11 items-center gap-2 rounded-xl border border-line bg-surface px-3.5 text-[22px]"
          >
            <svg width="14" height="14" viewBox="0 0 100 100" aria-hidden="true" className="text-accent">
              <path d="M50 12 90 84H10Z" fill="currentColor" />
            </svg>
            {streak.current}
          </span>
        )}
        <div className="relative">
          <Link to="/settings" aria-label="Settings" className="press grid size-11 place-items-center rounded-xl border border-line bg-surface text-fg">
            <PersonIcon />
          </Link>
          <span className="absolute -top-0.5 -right-0.5 grid place-items-center rounded-full bg-surface p-[3px]">
            <SyncIndicator compact />
          </span>
        </div>
      </div>
    </header>
  )
}
