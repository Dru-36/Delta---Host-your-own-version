// Drawn for this app: 24px grid, 1.75 stroke, round caps. Tab icons fill when selected.
import type { ReactNode } from 'react'

type P = { className?: string; filled?: boolean }

function Glyph({
  className,
  children,
  filled = false,
  size = '1.5em',
}: P & { children: ReactNode; size?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      aria-hidden
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  )
}

export function TodayIcon({ className, filled }: P) {
  return (
    <Glyph className={className} filled={filled}>
      {filled ? (
        <path
          fillRule="evenodd"
          d="M8 3.25h8A4.75 4.75 0 0 1 20.75 8v8A4.75 4.75 0 0 1 16 20.75H8A4.75 4.75 0 0 1 3.25 16V8A4.75 4.75 0 0 1 8 3.25zm4 7.15a1.6 1.6 0 1 0 .01 3.2 1.6 1.6 0 0 0-.01-3.2z"
        />
      ) : (
        <>
          <rect x="3.75" y="3.75" width="16.5" height="16.5" rx="4.25" />
          <circle cx="12" cy="12" r="1.35" fill="currentColor" stroke="none" />
        </>
      )}
    </Glyph>
  )
}

export function WorkoutIcon({ className, filled }: P) {
  return (
    <Glyph className={className} filled={filled}>
      {filled ? (
        <>
          <rect x="2.5" y="10.35" width="19" height="3.3" rx="1.65" />
          <rect x="6.15" y="6.4" width="2.35" height="11.2" rx="1.1" />
          <rect x="4.15" y="8.15" width="1.7" height="7.7" rx="0.85" />
          <rect x="15.5" y="6.4" width="2.35" height="11.2" rx="1.1" />
          <rect x="18.15" y="8.15" width="1.7" height="7.7" rx="0.85" />
        </>
      ) : (
        <>
          <path d="M3.5 12h17" />
          <path d="M7.2 7.6v8.8M5.2 9.2v5.6" />
          <path d="M16.8 7.6v8.8M18.8 9.2v5.6" />
        </>
      )}
    </Glyph>
  )
}

export function ProgressIcon({ className, filled }: P) {
  return (
    <Glyph className={className} filled={filled}>
      {filled ? (
        <>
          <rect x="3.8" y="12.2" width="3.6" height="7.2" rx="1.3" />
          <rect x="10.2" y="8" width="3.6" height="11.4" rx="1.3" />
          <rect x="16.6" y="3.8" width="3.6" height="15.6" rx="1.3" />
        </>
      ) : (
        <path d="M5.6 17.2V12.4M12 17.2V8.2M18.4 17.2V4.6" />
      )}
    </Glyph>
  )
}

export function SettingsIcon({ className }: P) {
  return (
    <Glyph className={className}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3.4v2.1M12 18.5v2.1M3.4 12h2.1M18.5 12h2.1M6 6l1.5 1.5M16.5 16.5 18 18M18 6l-1.5 1.5M7.5 16.5 6 18" />
    </Glyph>
  )
}

export function PersonIcon({ className }: P) {
  return (
    <Glyph className={className}>
      <circle cx="12" cy="8.5" r="3.6" />
      <path d="M4.8 19.5c1.4-3.3 4-4.9 7.2-4.9s5.8 1.6 7.2 4.9" />
    </Glyph>
  )
}

export function ChevronLeft({ className }: P) {
  return (
    <Glyph className={className}>
      <path d="M14.25 5.25 7.5 12l6.75 6.75" />
    </Glyph>
  )
}

export function ChevronRight({ className }: P) {
  return (
    <Glyph className={className}>
      <path d="M9.75 5.25 16.5 12l-6.75 6.75" />
    </Glyph>
  )
}

export function MoreIcon({ className }: P) {
  return (
    <Glyph className={className} filled>
      <circle cx="6" cy="12" r="1.35" />
      <circle cx="12" cy="12" r="1.35" />
      <circle cx="18" cy="12" r="1.35" />
    </Glyph>
  )
}

export function CheckIcon({ className }: P) {
  return (
    <Glyph className={className} size="1.15em">
      <path d="M5 12.5 9.5 17 19 7" />
    </Glyph>
  )
}

export function CloseIcon({ className }: P) {
  return (
    <Glyph className={className} size="1.25em">
      <path d="M7 7l10 10M17 7 7 17" />
    </Glyph>
  )
}

export function BackspaceIcon({ className }: P) {
  return (
    <Glyph className={className}>
      <path d="M8.5 6.5h8.2A2.3 2.3 0 0 1 19 8.8v6.4a2.3 2.3 0 0 1-2.3 2.3H8.5L4.2 12z" />
      <path d="M10.2 9.6 14.6 14M14.6 9.6l-4.4 4.4" />
    </Glyph>
  )
}

export function TrophyIcon({ className }: P) {
  return (
    <Glyph className={className} size="1em">
      <path d="M8.2 5h7.6v3.1a3.8 3.8 0 0 1-7.6 0z" />
      <path d="M8.2 7.2H6.3A2.6 2.6 0 0 0 8.6 10M15.8 7.2h1.9A2.6 2.6 0 0 1 15.4 10" />
      <path d="M12 12.2V15M9.2 18.5h5.6" />
    </Glyph>
  )
}

export function UpIcon({ className }: P) {
  return (
    <Glyph className={className} size="1em">
      <path d="M12 18V7M7.5 11 12 6.5 16.5 11" />
    </Glyph>
  )
}

export function EqualIcon({ className }: P) {
  return (
    <Glyph className={className} size="1em">
      <path d="M6 9.25h12M6 14.75h12" />
    </Glyph>
  )
}

export function PlusIcon({ className }: P) {
  return (
    <Glyph className={className} size="1em">
      <path d="M12 6v12M6 12h12" />
    </Glyph>
  )
}

/** Four-point spark, kept for the unused meal screens that still import it. */
export function SparklesIcon({ className }: P) {
  return (
    <Glyph className={className} size="1em">
      <path d="M12 3.5 13.2 9 18.5 12 13.2 15 12 20.5 10.8 15 5.5 12 10.8 9z" />
    </Glyph>
  )
}

/**
 * Delta's mark, "Ghost": a solid Δ half a length ahead of a dashed outline of the last one. Drawn in
 * currentColor, the ghost at reduced strength, so it works in any theme.
 */
export function Logo({ className }: P) {
  // Facet: a pyramid in two faces, cobalt (the text colour you give it) and lime (records).
  return (
    <svg viewBox="0 0 100 100" className={className} role="img" aria-label="Delta" width="1em" height="1em">
      <path d="M50 14 50 82 10 82Z" fill="currentColor" />
      <path d="M50 14 90 82 50 82Z" fill="var(--pr-fill)" />
    </svg>
  )
}

/** "How it works": a ring with an i. */
export function InfoIcon({ className }: P) {
  return (
    <Glyph className={className}>
      <circle cx="12" cy="12" r="8.75" />
      <path d="M12 11v5.25" />
      <circle cx="12" cy="7.9" r="0.4" fill="currentColor" />
    </Glyph>
  )
}

/** A bulb, for a note that is still learning (Pulse Age calibrating). */
export function BulbIcon({ className }: P) {
  return (
    <Glyph className={className}>
      <path d="M9.5 18h5M10.5 20.75h3M12 3.5a5.75 5.75 0 0 0-3.45 10.35c.55.45.95 1.1.95 1.85V16h5v-.3c0-.75.4-1.4.95-1.85A5.75 5.75 0 0 0 12 3.5z" />
    </Glyph>
  )
}

/** Streak flame: one teardrop with an inner notch. */
export function FlameIcon({ className, filled }: P) {
  return (
    <Glyph className={className} filled={filled}>
      <path d="M12 3.25c.6 3 4.5 5 4.5 9.4a4.5 4.5 0 0 1-9 0c0-1.7.8-2.9 1.7-3.8.2 1.4.9 2.1 1.6 2.3C10.6 8.6 10.7 5.6 12 3.25z" />
    </Glyph>
  )
}

/** A watch, for what a Fitbit recorded. */
export function WatchIcon({ className }: P) {
  return (
    <Glyph className={className} size="1em">
      <rect x="6" y="7" width="12" height="10" rx="3.5" />
      <path d="M9 7V3.5h6V7M9 17v3.5h6V17" />
    </Glyph>
  )
}
