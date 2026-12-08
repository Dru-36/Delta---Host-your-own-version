import type { ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { ChevronLeft, ChevronRight } from './icons'
import { btn } from './ui'

/**
 * Back button, serif title, optional subtitle and trailing action. Back goes to `backTo` if given, else back in
 * history, else `fallback`. The row aligns to the top, so Back stays put when a title or subtitle wraps.
 */
export function PageHeader({
  title,
  subtitle,
  back = true,
  backTo,
  fallback = '/',
  trailing,
  size = 'large',
}: {
  title: ReactNode
  subtitle?: ReactNode
  back?: boolean
  backTo?: string
  fallback?: string
  trailing?: ReactNode
  /** `compact` steps a long name (an exercise) down so it fits on one or two lines. */
  size?: 'display' | 'large' | 'compact'
}) {
  const navigate = useNavigate()
  const location = useLocation()
  return (
    <header className="flex items-start gap-1">
      {back && (
        <button
          className={`${btn.icon} shrink-0`}
          aria-label="Back"
          onClick={() =>
            backTo
              ? navigate(backTo)
              : location.key === 'default'
                ? navigate(fallback)
                : navigate(-1)
          }
        >
          <ChevronLeft />
        </button>
      )}
      <div className={`min-w-0 flex-1 ${back ? 'pl-1' : ''} ${size === 'display' ? '' : 'pt-1'}`}>
        <h1
          className={
            size === 'display'
              ? 'display'
              : size === 'compact'
                ? 'large-title !text-[28px]'
                : 'large-title'
          }
        >
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-[15px] text-muted">{subtitle}</p>}
      </div>
      {trailing && <div className="shrink-0 pt-0.5">{trailing}</div>}
    </header>
  )
}

/**
 * A compact ‹ label › stepper for a header's trailing slot: plain chevrons (never raised, so they don't read as a
 * second Back) around a 15 px label.
 */
export function Stepper({
  label,
  onPrev,
  onNext,
  canNext = true,
  canPrev = true,
  prevLabel = 'Previous day',
  nextLabel = 'Next day',
  groupLabel = 'Day',
}: {
  label: ReactNode
  onPrev: () => void
  onNext: () => void
  canNext?: boolean
  canPrev?: boolean
  prevLabel?: string
  nextLabel?: string
  groupLabel?: string
}) {
  return (
    <div className="flex items-center" aria-label={groupLabel} role="group">
      <button
        className="press grid size-11 place-items-center rounded-full text-fg disabled:opacity-30"
        aria-label={prevLabel}
        disabled={!canPrev}
        onClick={onPrev}
      >
        <ChevronLeft className="size-5" />
      </button>
      <span
        className="min-w-[4.5rem] text-center text-[15px] font-semibold whitespace-nowrap text-muted"
        aria-live="polite"
      >
        {label}
      </span>
      <button
        className="press grid size-11 place-items-center rounded-full text-fg disabled:opacity-30"
        aria-label={nextLabel}
        disabled={!canNext}
        onClick={onNext}
      >
        <ChevronRight className="size-5" />
      </button>
    </div>
  )
}
