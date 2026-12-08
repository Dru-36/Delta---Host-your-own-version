import { useEffect, useState } from 'react'
import { Logo } from '../components/icons'

/** How long the welcome stays before it fades, and the fade itself. */
export const WELCOME = { holdMs: 3200, fadeMs: 300 }

// Browser tests drive the app under webdriver; they see the welcome only when they ask for it with ?welcome.
const skipped = () => typeof navigator !== 'undefined' && navigator.webdriver && !location.search.includes('welcome')

/**
 * Shown once per cold open, over whatever screen the app opened on (Today from the home screen; a deep link keeps its
 * page). A tap skips it. It never comes back while the app stays open.
 */
export function Welcome() {
  const [phase, setPhase] = useState<'shown' | 'leaving' | 'gone'>(() => (skipped() ? 'gone' : 'shown'))

  useEffect(() => {
    if (phase === 'shown') {
      const id = setTimeout(() => setPhase('leaving'), WELCOME.holdMs)
      return () => clearTimeout(id)
    }
    if (phase === 'leaving') {
      const id = setTimeout(() => setPhase('gone'), WELCOME.fadeMs)
      return () => clearTimeout(id)
    }
  }, [phase])

  if (phase === 'gone') return null
  return (
    <div
      role="dialog"
      aria-label="Welcome to Delta"
      onPointerDown={() => setPhase('leaving')}
      className={`welcome fixed inset-0 z-50 flex flex-col items-center bg-bg px-9 pt-[env(safe-area-inset-top)] pb-[max(env(safe-area-inset-bottom),2rem)] text-center transition-opacity duration-300 ${phase === 'leaving' ? 'opacity-0' : ''}`}
    >
      <div className="flex flex-1 flex-col items-center justify-center pb-[10vh]">
        <div className="welcome-rise grid size-[132px] place-items-center rounded-2xl border border-line bg-[#101412]">
          <Logo className="size-[84px] text-accent" />
        </div>
        <h1 className="welcome-rise serif mt-8 text-[64px] leading-none tracking-[0.04em] uppercase [animation-delay:150ms]">Delta</h1>
        <p className="welcome-rise serif mt-4 text-[18px] text-fg italic [animation-delay:300ms]">Better than last time.</p>
        <p className="welcome-rise mt-5 max-w-[280px] text-[15px] leading-normal text-muted [animation-delay:450ms]">
          Every set, every night, every heartbeat in one place. Log your training, read your Fitbit, and beat last time.
        </p>
      </div>
      <div className="mb-8 w-full">
        <div className="h-1.5 overflow-hidden rounded-sm bg-surface-2" aria-hidden>
          <div className="welcome-fill h-full bg-accent" style={{ animationDuration: `${WELCOME.holdMs}ms` }} />
        </div>
        <p className="eyebrow mt-3.5 text-muted">Opening Today · Tap to skip</p>
      </div>
    </div>
  )
}
