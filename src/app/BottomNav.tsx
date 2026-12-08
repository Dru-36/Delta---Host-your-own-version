import { Link, useLocation } from 'react-router'

const tabs = [
  { to: '/', label: 'Today' },
  { to: '/workout', label: 'Workout' },
  { to: '/progress', label: 'Progress' },
]

/**
 * Which tab a screen belongs to, so a pushed screen keeps its tab pressed in and Back's destination is clear.
 * Health, body and settings screens open from Today; a health or body screen reached from Progress says so in
 * `state.from`.
 */
export function tabFor(pathname: string, from?: unknown): string {
  if (pathname.startsWith('/workout')) return '/workout'
  if (pathname.startsWith('/progress')) return '/progress'
  if (from === '/progress' && (pathname.startsWith('/health') || pathname.startsWith('/body')))
    return '/progress'
  return '/'
}

/** A floating bar; the current tab is filled cobalt. */
export function BottomNav() {
  const location = useLocation()
  const active = tabFor(location.pathname, (location.state as { from?: string } | null)?.from)
  return (
    // Content scrolls under the dock; the ground fades in behind it so nothing peeks past its rounded ends.
    // The space under the dock is padding, not the nav's margin, so the ground covers it too.
    <div className="bg-[linear-gradient(to_top,var(--bg)_65%,transparent)] pt-3 pb-[calc(16px+env(safe-area-inset-bottom))]">
      <nav
        aria-label="Tabs"
        className="tabbar mx-5 grid h-[60px] grid-cols-3 items-center gap-1 px-1.5"
      >
        {tabs.map(({ to, label }) => (
          <Link
            key={to}
            to={to}
            viewTransition
            aria-current={active === to ? 'page' : undefined}
            className={`press flex h-12 items-center justify-center rounded-xl text-[13px] font-bold tracking-[0.06em] uppercase ${active === to ? 'bg-accent text-accent-fg' : 'text-muted'}`}
          >
            {label}
          </Link>
        ))}
      </nav>
    </div>
  )
}
