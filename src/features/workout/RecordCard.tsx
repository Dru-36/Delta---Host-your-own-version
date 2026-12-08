import type { ReactNode } from 'react'

function Facet({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <path d="M50 14 50 82 10 82Z" fill="currentColor" />
      <path d="M50 14 90 82 50 82Z" fill="currentColor" fillOpacity="0.6" />
    </svg>
  )
}

/**
 * The record moment: lime, with the Facet in ink. `banner` (the live session) puts the Facet beside a
 * mono eyebrow and a condensed figure. `list` (the finish summary) puts a small Facet in the heading
 * and gives the records the card's full width, so long exercise names wrap less.
 */
export function RecordCard({
  label,
  headingLevel = 2,
  children,
  ariaLabel,
  variant = 'banner',
}: {
  label: string
  headingLevel?: 2 | 3
  children: ReactNode
  ariaLabel?: string
  variant?: 'banner' | 'list'
}) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  if (variant === 'list') {
    return (
      <section aria-label={ariaLabel} data-testid="record-card" className="rounded-2xl bg-pr-fill px-4 pt-3.5 pb-1.5 text-pr-fg">
        <div className="flex items-center gap-2">
          <Facet className="size-5 shrink-0" />
          <Heading className="eyebrow !text-pr-fg">{label}</Heading>
        </div>
        <div className="mt-1">{children}</div>
      </section>
    )
  }
  return (
    <section aria-label={ariaLabel} data-testid="record-card" className="flex items-center gap-3.5 rounded-2xl bg-pr-fill px-4 py-3.5 text-pr-fg">
      <Facet className="size-10 shrink-0" />
      <div className="min-w-0 flex-1">
        <Heading className="eyebrow !text-pr-fg">{label}</Heading>
        <div className="serif mt-1 text-[26px] leading-none">{children}</div>
      </div>
    </section>
  )
}
