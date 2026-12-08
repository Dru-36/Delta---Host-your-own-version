import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { chip } from '../../components/ui'
import type { HealthDayInput } from '../../domain/health'
import { nightClock, type SleepTimeline, type StageCode } from '../../domain/health/sleepTimeline'
import { hm } from './format'

// Tones differ in lightness as well as shade, so stages part in both themes; each row is named.
export const STAGE: Record<StageCode, { name: string; color: string }> = {
  d: { name: 'Deep', color: 'var(--accent)' },
  r: { name: 'REM', color: 'var(--pr-fill)' },
  l: { name: 'Light', color: 'color-mix(in srgb, var(--stone) 70%, var(--muted))' },
  w: { name: 'Awake', color: 'color-mix(in srgb, var(--warn) 60%, var(--surface))' },
  a: { name: 'Asleep', color: 'var(--accent)' },
  s: { name: 'Restless', color: 'color-mix(in srgb, var(--warn) 60%, var(--surface))' },
}
const ROWS_STAGED: StageCode[] = ['w', 'r', 'l', 'd']
const ROWS_CLASSIC: StageCode[] = ['w', 's', 'a']

const ROW_H = 32
const TOP = 10 // room for the brief-stir ticks
const LABEL_W = 52

/**
 * The night stretch by stretch. Press and drag (or hover, or use the arrow keys) to read any
 * moment; the header turns into the readout. `focus` lights up one stage, as the Stages list sets it.
 */
export function NightTimeline({ day, timeline, sentence, focus }: { day: HealthDayInput; timeline: SleepTimeline; sentence: string | null; focus: StageCode | null }) {
  const [scrub, setScrub] = useState<number | null>(null)
  const [dragging, setDragging] = useState(false)
  const [asTable, setAsTable] = useState(false)

  const t = timeline
  const staged = t.stages.some(([, , c]) => c === 'd' || c === 'l' || c === 'r')
  const rows = staged ? ROWS_STAGED : ROWS_CLASSIC
  const rowOf = (c: StageCode) => Math.max(0, rows.indexOf(c))
  const last = t.stages[t.stages.length - 1]!
  const len = Math.max(last[0] + last[1], ...t.out.map(([a, l]) => a + l))
  const pct = (m: number) => `${(m / len) * 100}%`
  const clock = (m: number) => nightClock(day, m) ?? hm(m)

  const at = scrub == null ? -1 : t.stages.findIndex(([a, l]) => scrub >= a && scrub < a + l)
  const seg = at >= 0 ? t.stages[at]! : null
  const active = seg ? seg[2] : focus
  const height = TOP + rows.length * ROW_H

  const scrubAt = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setScrub(Math.min(len - 0.01, Math.max(0, ((e.clientX - r.left) / r.width) * len)))
  }
  const onKey = (e: KeyboardEvent) => {
    let n: number
    if (e.key === 'ArrowRight') n = Math.min(t.stages.length - 1, at + 1)
    else if (e.key === 'ArrowLeft') n = Math.max(0, at < 0 ? 0 : at - 1)
    else if (e.key === 'Escape') return setScrub(null)
    else return
    e.preventDefault()
    const [a, l] = t.stages[n]!
    setScrub(a + l / 2)
  }

  // Hour ticks on the clock's whole hours, every other hour on a long night.
  const startClock = nightClock(day, 0)
  const ticks: { at: number; label: string }[] = []
  if (startClock) {
    const [h, m] = startClock.split(':').map(Number) as [number, number]
    const every = len > 6 * 60 ? 2 : 1
    for (let x = 60 - m; x < len - 20; x += 60) {
      if (x > 20 && (h + Math.round((m + x) / 60)) % every === 0) ticks.push({ at: x, label: nightClock(day, x)! })
    }
  }

  const readout = seg ? `${clock(scrub!)}, ${STAGE[seg[2]].name}, in a ${Math.round(seg[1])}-minute stretch` : 'Use the arrow keys to step through the night'

  return (
    <section aria-label="The night" className="card">
      <div className="flex min-h-9 items-center justify-between gap-2">
        {seg ? (
          <p className="flex min-w-0 items-center gap-2 text-[15px] font-semibold" aria-hidden>
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: STAGE[seg[2]].color }} />
            {STAGE[seg[2]].name}
            <span className="truncate font-normal text-muted">{Math.round(seg[1])}-min stretch</span>
          </p>
        ) : (
          <h2 className="eyebrow">The night</h2>
        )}
        <div className="flex shrink-0 items-center gap-2">
          <span className="tabular" aria-hidden={!!seg}>
            {seg ? <span className="figure text-[18px]">{clock(scrub!)}</span> : <span className="text-[13px] text-muted">{clock(0)} – {clock(len)}</span>}
          </span>
          <button className={chip(asTable)} onClick={() => setAsTable(!asTable)} aria-pressed={asTable}>
            Table
          </button>
        </div>
      </div>

      {sentence && <p className="serif mt-2.5 text-[16px] leading-[1.4] text-pretty italic">{sentence}</p>}

      {asTable ? (
        <table className="tabular mt-3 w-full text-sm">
          <caption className="sr-only">The night, stretch by stretch</caption>
          <tbody>
            {t.stages.map(([a, l, c], i) => (
              <tr key={i} className="border-b border-line last:border-0">
                <td className="py-1.5 text-muted">{clock(a)}</td>
                <td className="py-1.5">{STAGE[c].name}</td>
                <td className="py-1.5 text-right">{hm(l)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <>
          <div className="relative mt-3.5" style={{ height: height + 20 }}>
            {rows.map((c, i) => (
              <span
                key={c}
                className="absolute left-0 flex items-center text-[13px]"
                style={{ top: TOP + i * ROW_H, height: ROW_H, width: LABEL_W - 8, color: active === c ? 'var(--fg)' : 'var(--muted)', fontWeight: active === c ? 600 : 400 }}
              >
                {STAGE[c].name}
              </span>
            ))}
            <div
              data-scrub
              tabIndex={0}
              role="slider"
              aria-label="Scrub through the night"
              aria-valuemin={0}
              aria-valuemax={Math.round(len)}
              aria-valuenow={Math.round(scrub ?? 0)}
              aria-valuetext={readout}
              className="absolute top-0 right-0 cursor-ew-resize rounded-md outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              style={{ left: LABEL_W, height, touchAction: 'pan-y' }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId)
                setDragging(true)
                scrubAt(e)
              }}
              onPointerMove={(e) => (dragging || e.pointerType === 'mouse') && scrubAt(e)}
              onPointerUp={() => {
                setDragging(false)
                setScrub(null)
              }}
              onPointerCancel={() => {
                setDragging(false)
                setScrub(null)
              }}
              onPointerLeave={() => !dragging && setScrub(null)}
              onKeyDown={onKey}
              onBlur={() => setScrub(null)}
            >
              {rows.map((c, i) => (
                <span key={c} className="absolute inset-x-0 h-px bg-line opacity-50" style={{ top: TOP + i * ROW_H + ROW_H / 2 }} />
              ))}
              {t.stirs.map(([a], i) => (
                <span key={i} className="absolute top-0 -ml-px h-1.5 w-0.5 rounded-full bg-muted" style={{ left: pct(a) }} />
              ))}
              {t.out.map(([a, l], i) => (
                <span key={i} className="night-hatch absolute rounded-[3px]" style={{ left: pct(a), width: `calc(${pct(l)} + 2px)`, top: TOP, height: rows.length * ROW_H }} />
              ))}
              {t.stages.slice(1).map(([a, , c], i) => {
                const p = rowOf(t.stages[i]![2])
                const q = rowOf(c)
                return (
                  <span
                    key={`l${i}`}
                    className="absolute w-px bg-fg/20 transition-opacity duration-150 ease-out"
                    style={{ left: pct(a), top: TOP + Math.min(p, q) * ROW_H + ROW_H / 2, height: Math.abs(p - q) * ROW_H, opacity: active ? 0.3 : 1 }}
                  />
                )
              })}
              {t.stages.map(([a, l, c], i) => (
                <span
                  key={i}
                  className="absolute h-6 rounded-[6px] transition-opacity duration-150 ease-out"
                  style={{ left: pct(a), width: `max(2px, ${pct(l)})`, top: TOP + rowOf(c) * ROW_H + 4, background: STAGE[c].color, opacity: active && c !== active ? 0.22 : 1 }}
                />
              ))}
              {seg && (
                <>
                  <span className="pointer-events-none absolute top-0 -ml-px w-0.5 rounded-full bg-fg" style={{ left: pct(scrub!), height: height - 4 }} />
                  <span
                    className="pointer-events-none absolute -mt-1.5 -ml-1.5 size-3 rounded-full bg-fg"
                    style={{ left: pct(scrub!), top: TOP + rowOf(seg[2]) * ROW_H + ROW_H / 2, boxShadow: '0 0 0 3px var(--surface)' }}
                  />
                </>
              )}
            </div>
            {ticks.map((k) => (
              <span
                key={k.at}
                className="tabular absolute bottom-0 -translate-x-1/2 text-[13px] whitespace-nowrap text-muted"
                style={{ left: `calc(${LABEL_W}px + (100% - ${LABEL_W}px) * ${k.at / len})` }}
              >
                {k.label}
              </span>
            ))}
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted">
            {t.out.length > 0 && (
              <span className="flex items-center gap-1.5">
                <span className="night-hatch h-2.5 w-3 rounded-[2px]" />
                Out of bed
              </span>
            )}
            {t.stirs.length > 0 && (
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-0.5 rounded-full bg-muted" />
                Brief stir
              </span>
            )}
            <span className="ml-auto">Drag to explore</span>
          </div>
        </>
      )}
    </section>
  )
}
