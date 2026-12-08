import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ChevronRight } from './icons'
import { arcOffset, bandArc, CIRC, DIAL, fillFraction } from './dialMath'

export interface DialProps {
  /** Small caps name under the ring, e.g. "Recovery". */
  label: string
  /** Arc colour, a CSS value such as "var(--sleep)". */
  color: string
  /** The number on the ring, or null for the empty state ("–"). */
  value: number | null
  /** What `value` reads as in the centre, e.g. "81" or "11.2". */
  text?: string
  /** Ring is full at this value (100 or 21). */
  max: number
  unit?: '%'
  /** A target band on the ring (Strain). */
  target?: { low: number; high: number } | null
  /** Recovery before it is scored: track only, "Calibrating" and "3/7". */
  calibrating?: { nights: number; needed: number } | null
  /** Spoken label; build it with dialLabel. */
  ariaLabel: string
  /** Makes the dial a link (Today). Without it the dial is a plain figure (detail screens). */
  to?: string
  size?: 'sm' | 'lg'
  /** A detail screen's name for the figure, under it inside the ring ("Sleep performance"). */
  caption?: string
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** The band's dash pattern rescaled to a smaller radius. */
function bandInner(band: { dash: string }, r: number): string {
  const k = r / DIAL.r
  return band.dash.split(' ').map((n) => parseFloat(n) * k).join(' ')
}

function Ring({ color, value, max, target, shown }: Pick<DialProps, 'color' | 'value' | 'max' | 'target'> & { shown: boolean }) {
  const band = target ? bandArc(target.low, target.high, max) : null
  const filled = shown ? fillFraction(value, max) : 0
  return (
    <svg viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90" aria-hidden>
      <circle cx="50" cy="50" r={DIAL.r} fill="none" stroke="var(--surface-2)" strokeWidth={DIAL.stroke} />
      {band && (
        // The target is a thin arc just inside the ring, so it stays visible under a filled arc.
        <circle cx="50" cy="50" r={DIAL.r - 8} fill="none" stroke="var(--beat)" strokeWidth={3.5} strokeDasharray={bandInner(band, DIAL.r - 8)} strokeDashoffset={band.offset * ((DIAL.r - 8) / DIAL.r)} />
      )}
      {value != null && value > 0 && (
        <circle
          cx="50"
          cy="50"
          r={DIAL.r}
          fill="none"
          stroke={color}
          strokeWidth={DIAL.stroke}
          strokeLinecap="butt"
          strokeDasharray={CIRC}
          strokeDashoffset={arcOffset(filled)}
          className="dial-arc"
        />
      )}
    </svg>
  )
}

/** A ring with its value in the middle and its name below. Arcs fill with a short spring on mount; instantly under reduced motion. */
export function Dial({ label, color, value, text, max, unit, target, calibrating, ariaLabel, to, size = 'sm', caption }: DialProps) {
  const [shown, setShown] = useState(reduced)
  useEffect(() => {
    if (shown) return
    const id = requestAnimationFrame(() => setShown(true))
    return () => cancelAnimationFrame(id)
  }, [shown])

  const big = size === 'lg'
  const centre = calibrating ? (
    <>
      <span className={`${big ? 'text-[15px]' : 'text-[13px]'} font-semibold leading-tight`}>Calibrating</span>
      <span className="tabular text-[13px] text-muted">{calibrating.nights}/{calibrating.needed}</span>
    </>
  ) : value == null ? (
    <span className={`figure ${big ? 'text-[44px]' : 'text-[28px]'} text-ghost`}>–</span>
  ) : (
    <span className={`figure ${big ? 'text-[64px]' : 'text-[34px]'} leading-none`}>
      {text ?? Math.round(value)}
      {unit && <span className={`${big ? 'text-[26px]' : 'text-[16px]'} ml-px text-muted`}>{unit}</span>}
    </span>
  )

  const body = (
    <>
      {/* A bare ring on the graph paper, like a gauge on an instrument panel. */}
      <span className={`block aspect-square w-full ${big ? 'max-w-[220px]' : 'max-w-[112px] p-[2%]'}`}>
        <span className="relative block size-full">
          <Ring color={color} value={calibrating ? null : value} max={max} target={calibrating ? null : target} shown={shown} />
          <span className="absolute inset-0 grid place-content-center justify-items-center text-fg">
            {centre}
            {caption && !calibrating && <span className="eyebrow mt-2 !text-fg">{caption}</span>}
          </span>
        </span>
      </span>
      {/* Detail screens already name the dial in their title, so only Today's linked dials carry a label. */}
      {to && (
        <span className="eyebrow mt-1 flex min-h-11 items-center justify-center gap-0.5 !text-fg">
          {label}
          <ChevronRight className="size-4" />
        </span>
      )}
    </>
  )
  const cls = 'flex min-w-0 flex-col items-center'
  if (!to) {
    return (
      <div role="img" aria-label={ariaLabel} className={`${cls} mx-auto w-full ${big ? 'max-w-[220px]' : ''}`}>
        {body}
      </div>
    )
  }
  return (
    <Link to={to} aria-label={ariaLabel} className={`${cls} press rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}>
      {body}
    </Link>
  )
}
