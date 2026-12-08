import { Link, useLocation } from 'react-router'
import { useActiveSession } from '../db/queries'
import { formatElapsed } from '../domain/dates'
import { useNow } from '../components/useNow'

/** Shown on every tab while a workout is in progress. Elapsed time comes from started_at. */
export function ResumeBar() {
  const session = useActiveSession()
  const now = useNow()
  const { pathname } = useLocation()
  if (!session || pathname.startsWith('/workout/session')) return null
  return (
    <div className="px-5 pb-3">
      <Link
        to="/workout/session"
        className="press flex min-h-12 items-center justify-between rounded-2xl bg-accent px-5 text-[15px] font-bold tracking-[0.04em] text-accent-fg uppercase"
      >
        <span>Workout in progress</span>
        <span className="figure tabular text-[24px]">{formatElapsed(now - Date.parse(session.started_at))}</span>
      </Link>
    </div>
  )
}
