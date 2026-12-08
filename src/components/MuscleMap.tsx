import { useState, type KeyboardEvent } from 'react'
import { BACK, FRONT, SILHOUETTE, type Region } from './muscleMapShapes'
import { SHADE_FILL, SHADE_LEGEND, fmtSets, setsLabel, shadeStep } from './muscleMapShade'

const MIRROR = 'translate(100 0) scale(-1 1)'
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

interface Props {
  counts: Record<string, number>
  exercises?: Record<string, { name: string; sets: number }[]>
  /** The figure's accessible name. */
  label?: string
}

/** Front and back of the body, each muscle shaded by its sets; tap one to see the number and, given `exercises`, where it came from. */
export function MuscleMap({ counts, exercises, label = 'Muscles worked' }: Props) {
  const [picked, setPicked] = useState<string | null>(null)
  const toggle = (m: string) => setPicked((cur) => (cur === m ? null : m))
  const sets = (m: string) => counts[m] ?? 0
  const lines = picked ? (exercises?.[picked] ?? []) : []

  const figure = (name: string, regions: Region[], seen: Set<string>) => (
    <svg viewBox="0 0 100 220" className="min-w-0 flex-1" role="group" aria-label={`${name} view`} onClick={() => setPicked(null)}>
      <g fill="var(--surface-2)" stroke="none" strokeWidth="0.6" strokeLinejoin="round">
        <ellipse {...SILHOUETTE.head} />
        <path d={SILHOUETTE.neck} />
        <path d={SILHOUETTE.body} />
        <path d={SILHOUETTE.arm} />
        <path d={SILHOUETTE.arm} transform={MIRROR} />
      </g>
      <g stroke="var(--bg)" strokeWidth="0.9" strokeLinejoin="round">
        {regions.map((r) => {
          // A muscle drawn on both figures (shoulders, forearms, calves) is one control: the first
          // figure carries it, the other is a pointer-only twin so the page has no duplicate buttons.
          const first = !seen.has(r.muscle)
          seen.add(r.muscle)
          const common = {
            fill: SHADE_FILL[shadeStep(sets(r.muscle))],
            className: 'cursor-pointer outline-none focus-visible:outline-2 focus-visible:outline-fg',
            onClick: (e: React.MouseEvent) => {
              e.stopPropagation()
              toggle(r.muscle)
            },
          }
          const paths = (
            <>
              <path d={r.d} />
              <path d={r.d} transform={MIRROR} />
            </>
          )
          return first ? (
            <g
              key={r.muscle}
              {...common}
              role="button"
              tabIndex={0}
              aria-label={`${cap(r.muscle)}, ${setsLabel(sets(r.muscle))}`}
              aria-pressed={picked === r.muscle}
              onKeyDown={(e: KeyboardEvent) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  toggle(r.muscle)
                }
              }}
            >
              {paths}
            </g>
          ) : (
            <g key={r.muscle} {...common} aria-hidden="true">
              {paths}
            </g>
          )
        })}
      </g>
      {picked && regions.some((r) => r.muscle === picked) && (
        <g fill="none" stroke="var(--fg)" strokeWidth="1.6" strokeLinejoin="round" pointerEvents="none">
          <path d={regions.find((r) => r.muscle === picked)!.d} />
          <path d={regions.find((r) => r.muscle === picked)!.d} transform={MIRROR} />
        </g>
      )}
    </svg>
  )

  const seen = new Set<string>()
  return (
    <div role="group" aria-label={label}>
      <div className="mx-auto flex max-w-[440px] gap-2">
        {figure('Front', FRONT, seen)}
        {figure('Back', BACK, seen)}
      </div>
      <ul className="mt-2 flex justify-center gap-x-4 text-xs text-muted" aria-label="Sets key">
        {SHADE_LEGEND.map((l) => (
          <li key={l.label} className="flex items-center gap-1.5">
            <span className="size-3 rounded-sm border border-line" style={{ background: SHADE_FILL[l.shade] }} />
            {l.label}
          </li>
        ))}
      </ul>
      <div aria-live="polite">
        {picked && (
          <div className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="tabular font-semibold">
                {cap(picked)} · {setsLabel(sets(picked))}
              </span>
              <button className="hit min-h-9 px-2 text-muted" onClick={() => setPicked(null)}>
                Close
              </button>
            </div>
            {lines.length > 0 && (
              <ul className="tabular mt-1">
                {lines.map((l) => (
                  <li key={l.name} className="flex justify-between gap-3 py-0.5">
                    <span className="min-w-0">{l.name}</span>
                    <span className="text-muted">{fmtSets(l.sets)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
