import { lazy, Suspense, useRef, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { Bone, useShowSkeleton } from '../../components/Skeleton'
import { PageHeader, Stepper } from '../../components/PageHeader'
import { formatDate } from '../workout/format'
import { well } from '../../components/ui'
import { addDays, parseLocalDate, toLocalDate, type LocalDate } from '../../domain/dates'
import type { VitalReading } from '../../domain/health'
import { signed } from './format'
import { HealthSyncLine } from './HealthSyncLine'
import { useHealth, type HealthView } from './useHealth'

const HealthTrend = lazy(() => import('./HealthTrend'))

/** The day a detail screen shows: ?date=YYYY-MM-DD from Today's selector, else today. */
export function useHealthDate(): LocalDate {
  const [params] = useSearchParams()
  const d = params.get('date')
  return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : toLocalDate()
}

/** Steps the screen's ?date= by `delta` days, never past today; replaces the entry, so Back still returns to where you came from. */
function useShiftDay(date: LocalDate) {
  const [, setParams] = useSearchParams()
  const today = toLocalDate()
  return (delta: number) => {
    const next = addDays(date, delta)
    if (next > today) return
    setParams(next === today ? {} : { date: next }, { replace: true })
  }
}

/**
 * Back button, serif title with a Day stepper on the right, then the content; a
 * sideways swipe outside the charts steps too. A skeleton shows only if loading passes 300 ms.
 */
export function HealthPage({ title, date, view, children, size = 'display' }: { size?: 'display' | 'large' | 'compact'; title: string; date: LocalDate; view: HealthView; children: ReactNode }) {
  const slow = useShowSkeleton(view.loading)
  const shift = useShiftDay(date)
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const today = toLocalDate()
  const when = date === today ? 'Today' : formatDate(parseLocalDate(date))
  return (
    <div
      className="flex flex-col gap-[18px]"
      onPointerDown={(e) => {
        // Charts and the sleep timeline take their own drags (a cursor follows the finger).
        swipe.current = (e.target as Element).closest('.recharts-wrapper, [data-scrub]') ? null : { x: e.clientX, y: e.clientY }
      }}
      onPointerUp={(e) => {
        const start = swipe.current
        swipe.current = null
        if (!start) return
        const dx = e.clientX - start.x
        if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(e.clientY - start.y)) shift(dx > 0 ? -1 : 1)
      }}
    >
      <PageHeader
        title={title}
        size={size}
        trailing={<Stepper label={when} onPrev={() => shift(-1)} onNext={() => shift(1)} canNext={date < today} />}
      />
      {date === today && <HealthSyncLine />}
      {view.loading ? (
        slow && (
          <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-[18px]">
            <Bone className="mx-auto block aspect-square w-full max-w-[220px] rounded-full" />
            <Bone className="block h-32 w-full rounded-2xl" />
          </div>
        )
      ) : (
        children
      )}
    </div>
  )
}

export { useHealth }

/** A 30-day trend card; Recharts loads on demand and the card keeps its height meanwhile. */
export function Trend({ title, points, color, format, domain, ticks }: { title: string; points: { date: string; value: number | null }[]; color: string; format: (v: number) => string; domain?: [number, number]; ticks?: number[] }) {
  return (
    <Suspense fallback={<div className="h-[310px] rounded-2xl border border-line bg-surface" aria-hidden />}>
      <HealthTrend title={title} points={points} color={color} format={format} domain={domain} ticks={ticks} />
    </Suspense>
  )
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={well}>
      <h2 className="eyebrow mb-2">{title}</h2>
      {children}
    </section>
  )
}

/** Plain statement of what to do when a screen has nothing to show. */
export function Needs({ children }: { children: ReactNode }) {
  return <p className={`${well} text-[17px]`}>{children}</p>
}

export function Row({ label, value, sub }: { label: ReactNode; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 border-b border-line py-1.5 last:border-0">
      <span className="min-w-0">
        <span className="block text-[17px]">{label}</span>
        {sub && <span className="block text-[13px] text-muted">{sub}</span>}
      </span>
      <span className="figure shrink-0 text-[22px] whitespace-nowrap">{value}</span>
    </div>
  )
}

const VITAL: Record<VitalReading['key'], { name: string; unit: string; digits: number }> = {
  restingHr: { name: 'Resting heart rate', unit: 'bpm', digits: 0 },
  hrv: { name: 'HRV', unit: 'ms', digits: 0 },
  breathing: { name: 'Breathing rate', unit: 'br/min', digits: 1 },
  spo2: { name: 'Blood oxygen', unit: '%', digits: 0 },
  skinTemp: { name: 'Skin temperature', unit: '°C vs usual', digits: 1 },
}

const STATUS = { in_range: 'In range', high: 'Above range', low: 'Below range', no_data: 'No reading' } as const

/** Where the value sits on its range track: the range fills the middle half, so a reading outside it lands in the margins. */
function markerAt(v: VitalReading): number | null {
  if (v.value == null || !v.range) return null
  const span = v.range.high - v.range.low
  if (span <= 0) return 50
  return Math.min(96, Math.max(4, 25 + ((v.value - v.range.low) / span) * 50))
}

/** One vital as a well: value, a track with your range as a beat-tint band and the reading as an ink marker, then the range in words. */
export function VitalRow({ v, withSource = false }: { v: VitalReading; withSource?: boolean }) {
  const f = VITAL[v.key]
  const fmt = (n: number) => (v.key === 'skinTemp' ? signed(n, f.digits) : n.toFixed(f.digits))
  const range = v.range ? `${fmt(v.range.low)}${v.key === 'skinTemp' ? ' to ' : '–'}${fmt(v.range.high)}` : null
  const source = v.rangeSource === 'google' ? 'Fitbit' : v.rangeSource === 'baseline' ? '30-day baseline' : null
  const at = markerAt(v)
  return (
    <li className={`${well} flex flex-col`}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[15px] font-semibold">{f.name}</span>
        <span className="tabular shrink-0">
          <span className="figure text-[30px]">{v.value == null ? '–' : fmt(v.value)}</span> <span className="text-[13px] text-muted">{f.unit}</span>
        </span>
      </div>
      <div aria-hidden className="relative mt-2.5 h-3 rounded-full bg-surface">
        {v.range && <span className="absolute inset-y-0.5 left-1/4 w-1/2 rounded bg-beat/35" />}
        {at != null && <span className="absolute -inset-y-1 w-[3px] -translate-x-1/2 rounded-full bg-fg" style={{ left: `${at}%` }} />}
      </div>
      <p className="tabular mt-1.5 text-[13px] text-muted">
        {range ? `Your range ${range}` : 'Needs more nights for a range'}
        {withSource && source ? ` · ${source}` : ''}
        {' · '}
        <span className={v.status === 'in_range' ? 'text-beat' : v.status === 'no_data' ? '' : 'text-warn'}>{v.status === 'no_data' && v.value != null ? 'No range yet' : STATUS[v.status]}</span>
      </p>
    </li>
  )
}
