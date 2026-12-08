import { Link } from 'react-router'
import { Bone, useShowSkeleton } from '../../components/Skeleton'
import { ChevronRight } from '../../components/icons'
import { btn, card } from '../../components/ui'
import { addDays, toLocalDate, type LocalDate } from '../../domain/dates'
import type { HealthScores } from '../../domain/health'
import { healthPath, staleSince } from './format'
import { RecoveryDial, SleepDial, StrainDial } from './HealthDials'
import { HealthSyncLine } from './HealthSyncLine'
import { InsightCard } from './InsightCard'
import { useHealth, useHealthConnected } from './useHealth'

/** True when the day has anything to say beyond "–". */
function hasAnything(s: HealthScores): boolean {
  return s.sleep.performance != null || s.strain.value != null || s.recovery.status === 'scored' || s.recovery.nights > 0 || s.healthMonitor.measured > 0
}

function Skeleton() {
  return (
    <div className="grid grid-cols-3 gap-2" aria-busy="true" aria-label="Loading health scores">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col items-center">
          <Bone className="block aspect-square w-full rounded-full" />
          <span className="flex min-h-11 items-center"><Bone className="w-16" /></span>
        </div>
      ))}
    </div>
  )
}

/** Sleep, Recovery and Strain dials for the chosen day, the insight card and the Health Monitor row. */
export function TodayHealth({ date }: { date: LocalDate }) {
  const connected = useHealthConnected()
  const h = useHealth(date)
  const slow = useShowSkeleton(h.loading)
  const today = toLocalDate()
  // A day that hasn't happened has no night and no strain; WeekStrip's message covers it.
  if (date > today) return null
  if (h.loading) return slow ? <Skeleton /> : null
  if (!h.hasRows && connected !== true) {
    // Local-only or not connected. While the connection is still being asked about, show nothing, so the prompt never flashes.
    if (connected === undefined) return null
    return (
      <Link to="/settings" className={`${btn.secondary} grid place-items-center text-center`}>
        Connect Fitbit for sleep and recovery
      </Link>
    )
  }
  const s = h.scores!
  const m = s.healthMonitor
  const isToday = date === today
  // Rows stop arriving when Google is disconnected or the sync fails; say so rather than show "–" as if final.
  // Yesterday alone isn't stale: just after midnight today's row waits for the next hourly fetch.
  const newest = h.days.at(-1)?.date
  const stale = isToday && newest && newest < addDays(today, -1) ? staleSince(newest, today) : null
  const ok = m.measured > 0 && m.inRange === m.measured
  return (
    <>
      <section aria-label="Sleep, recovery and strain" className="flex flex-col gap-3 pt-1.5">
        <div className="grid grid-cols-3 gap-2">
          <SleepDial scores={s} date={date} link />
          <RecoveryDial scores={s} date={date} link />
          <StrainDial scores={s} date={date} link />
        </div>
        {isToday && <HealthSyncLine onlyWhenNeeded />}
        {stale && (
          <Link to="/settings" className="press inline-flex min-h-11 items-center text-[15px] font-medium text-muted underline decoration-line underline-offset-4">
            Fitbit data last came in {stale}. Check Google Health in Settings.
          </Link>
        )}
      </section>
      {/* Advice is for the day ahead, so the card shows on today only. */}
      {isToday && !stale && hasAnything(s) && <InsightCard key={date} date={date} scores={s} />}
      <Link to={healthPath('monitor', date)} className={`${card} press flex min-h-14 items-center gap-2.5 py-0! pr-3`}>
        <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${m.measured === 0 ? 'bg-ghost' : ok ? 'bg-beat' : 'bg-recovery-yellow'}`} />
        <span className="eyebrow min-w-0 flex-1 whitespace-nowrap text-fg!">Health Monitor</span>
        <span className="tabular shrink-0 text-[15px] whitespace-nowrap text-muted">{m.measured > 0 ? `${m.inRange} of ${m.measured} in range` : 'Building your ranges'}</span>
        <ChevronRight className="shrink-0 text-muted" />
      </Link>
    </>
  )
}
