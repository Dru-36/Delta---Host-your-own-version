import { useState, type ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, LabelList, Line, LineChart, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts'
import { MuscleMap } from '../../components/MuscleMap'
import { Bone } from '../../components/Skeleton'
import { card, chip } from '../../components/ui'
import { mean } from '../../domain/health/days'
import { capitalise } from '../workout/format'
import { rollingMean } from '../../domain/health/rolling'
import { dayLabel, niceScale, tickLabel } from './axis'

// Recharts lives only in this module, which is loaded on demand, so app start-up stays fast.
// Most charts are single-series: the card title names the series, so there's no legend box.
// Body charts pair a main series (chart green) with a reference (muted, dashed or hollow); those carry a legend.

const C = { mark: 'var(--chart)', grid: 'var(--chart-grid)', ink: 'var(--muted)', fg: 'var(--fg)', surface: 'var(--surface)', dot: 'color-mix(in srgb, var(--muted) 55%, transparent)' }
const tick = { fill: C.ink, fontSize: 11 }

const shortDate = dayLabel
export { shortDate }

function ChartCard({ title, aside, action, children, table, loading = false, toggle = 'Table' }: { toggle?: string; title: string; aside?: string; action?: ReactNode; children: ReactNode; table: ReactNode; loading?: boolean }) {
  const [asTable, setAsTable] = useState(false)
  return (
    <section className={`${card} pt-4`} aria-busy={loading || undefined}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <h3 className="eyebrow">{title}</h3>
          {aside && <span className="tabular text-[15px] text-muted">{aside}</span>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {action}
          <button className={`${chip(asTable)} disabled:opacity-40`} disabled={loading} onClick={() => setAsTable(!asTable)} aria-pressed={asTable}>
            {toggle}
          </button>
        </div>
      </div>
      {asTable ? <div className="max-h-64 overflow-y-auto">{table}</div> : children}
    </section>
  )
}

function TooltipBox({ label, value, extra }: { label: string; value: string; extra?: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2 shadow-sm text-[15px]">
      <div className="text-muted">{label}</div>
      <div className="tabular font-semibold text-fg">{value}</div>
      {extra && <div className="tabular text-muted">{extra}</div>}
    </div>
  )
}

/** Legend for a main series and a reference: identity by shape as well as colour. */
function Legend({ main, mainShape, reference, refShape }: { main: string; mainShape: 'line' | 'bar'; reference: string; refShape: 'dot' | 'dash' }) {
  return (
    <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
      <span className="flex items-center gap-1.5">
        <span className={mainShape === 'line' ? 'h-0.5 w-4 rounded bg-chart' : 'size-3 rounded-sm bg-chart'} />
        {main}
      </span>
      <span className="flex items-center gap-1.5">
        {refShape === 'dot' ? (
          <span className="size-2 rounded-full bg-muted/55" />
        ) : (
          <span className="w-4 border-t-2 border-dashed border-muted" />
        )}
        {reference}
      </span>
    </div>
  )
}

const kgFmt = (v: number) => `${(Math.round(v * 10) / 10).toFixed(1)} kg`

/** Daily readings as hollow dots, trend as the line. */
export function WeightChart({ points, action, hero }: { points: { date: string; weight: number | null; trend: number }[]; action?: ReactNode; hero?: { value: string; aside?: string } }) {
  const values = points.flatMap((p) => (p.weight === null ? [p.trend] : [p.trend, p.weight]))
  const { ticks, domain } = niceScale(Math.min(...values), Math.max(...values))
  const table = <DataTable rows={[...points].reverse().filter((p) => p.weight !== null).map((p) => [shortDate(p.date), `${kgFmt(p.weight!)} · trend ${kgFmt(p.trend)}`])} />
  return (
    <ChartCard title="Weight" action={action} table={table}>
      {points.length < 2 ? (
        <p className="py-8 text-center text-[15px] text-muted">Weigh in on a few days to see your trend.</p>
      ) : (
        <>
          {hero && (
            <p className="mb-1">
              <span className="figure text-[52px] leading-none">{hero.value}</span>
              {hero.aside && <span className="serif ml-2 text-[18px] text-muted">{hero.aside}</span>}
            </p>
          )}
          <Legend main="Trend" mainShape="line" reference="Daily reading" refShape="dot" />
          <div className="h-52" role="img" aria-label={`Weight from ${shortDate(points[0]!.date)}: trend ${kgFmt(points[0]!.trend)} to ${kgFmt(points.at(-1)!.trend)}`}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={C.grid} />
                <XAxis dataKey="date" tickFormatter={shortDate} tick={tick} axisLine={false} tickLine={false} minTickGap={24} tickMargin={8} padding={{ left: 12 }} />
                <YAxis tick={tick} axisLine={false} tickLine={false} width={44} domain={domain} ticks={ticks} tickFormatter={tickLabel} />
                <Tooltip
                  cursor={{ stroke: C.ink, strokeDasharray: '3 3' }}
                  content={({ active, payload }) => {
                    const p = payload?.[0]?.payload as { date: string; weight: number | null; trend: number } | undefined
                    return active && p ? <TooltipBox label={shortDate(p.date)} value={`Trend ${kgFmt(p.trend)}`} extra={p.weight !== null ? `Reading ${kgFmt(p.weight)}` : 'No reading'} /> : null
                  }}
                />
                <Scatter dataKey="weight" fill={C.dot} shape={(p: { cx?: number; cy?: number }) => <circle cx={p.cx} cy={p.cy} r={3} fill={C.dot} />} isAnimationActive={false} />
                <Line type="monotone" dataKey="trend" stroke={C.mark} strokeWidth={2} dot={false} activeDot={{ r: 5, fill: C.mark, stroke: C.surface, strokeWidth: 2 }} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </ChartCard>
  )
}

function DataTable({ rows }: { rows: [string, string][] }) {
  return (
    <table className="tabular w-full text-[15px]">
      <tbody>
        {rows.map(([k, v], i) => (
          <tr key={i} className="border-b border-line last:border-0">
            <td className="py-1.5 text-muted">{k}</td>
            <td className="py-1.5 text-right">{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export interface Point {
  date: string
  value: number
}

/** A trend over time: 2px line, 8px markers, crosshair + tooltip on hover/touch. */
export function TrendChart({ title, aside, points, format, color: colorProp, empty, hero = false }: { hero?: boolean; title: string; aside?: string; points: Point[]; format: (v: number) => string; color?: string; empty?: string }) {
  // The e1RM series is the record series, so it takes the record colour.
  const color = colorProp ?? (title.startsWith('Estimated 1RM') ? 'var(--pr)' : C.mark)
  const table = <DataTable rows={[...points].reverse().map((p) => [shortDate(p.date), format(p.value)])} />
  const { ticks, domain } = points.length ? niceScale(Math.min(...points.map((p) => p.value)), Math.max(...points.map((p) => p.value))) : { ticks: [], domain: [0, 1] as [number, number] }
  return (
    <ChartCard title={title} aside={hero ? undefined : aside} table={table}>
      {points.length < 2 ? (
        <p className="py-8 text-center text-[15px] text-muted">
          {empty ?? (points.length === 0 ? 'No data in this range yet.' : `One workout so far: ${format(points[0]!.value)}. Log another to see a trend.`)}
        </p>
      ) : (
        <>
        {hero && (
          <p className="mb-1">
            <span className="figure text-[52px] leading-none">{format(points.at(-1)!.value)}</span>
            {aside && <span className="serif ml-2 text-[18px] text-muted">{aside}</span>}
          </p>
        )}
        <div className="h-52" role="img" aria-label={`${title}: ${points.length} points from ${shortDate(points[0]!.date)} to ${shortDate(points.at(-1)!.date)}`}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={C.grid} />
              <XAxis dataKey="date" tickFormatter={shortDate} tick={tick} axisLine={false} tickLine={false} minTickGap={24} tickMargin={8} padding={{ left: 12 }} />
              <YAxis tick={tick} axisLine={false} tickLine={false} width={44} domain={domain} ticks={ticks} tickFormatter={tickLabel} />
              <Tooltip
                cursor={{ stroke: C.ink, strokeDasharray: '3 3' }}
                content={({ active, payload }) =>
                  active && payload?.[0] ? (
                    <TooltipBox label={shortDate(String(payload[0].payload.date))} value={format(Number(payload[0].value))} />
                  ) : null
                }
              />
              <Line
                type="linear"
                dataKey="value"
                stroke={color}
                strokeWidth={2.4}
                dot={(p: { cx?: number; cy?: number; index?: number }) => {
                  const last = p.index === points.length - 1
                  return <circle key={p.index} cx={p.cx} cy={p.cy} r={last ? 5 : 3} fill={last ? color : C.dot} stroke={C.surface} strokeWidth={2} />
                }}
                activeDot={{ r: 6, fill: color, stroke: C.surface, strokeWidth: 2 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        </>
      )}
    </ChartCard>
  )
}

/**
 * A daily health series: each day a small dot, its 7-day average the line, the period's average
 * beside the title. `domain` fixes the scale (0–100 for scores) so a calm month doesn't look jagged;
 * without it the scale pads the readings by a tenth of their spread.
 */
export function DailyTrendChart({ title, points, format, color, domain, ticks, empty }: { title: string; points: Point[]; format: (v: number) => string; color: string; domain?: [number, number]; ticks?: number[]; empty?: string }) {
  const avg = rollingMean(points)
  const rows = points.map((p, i) => ({ date: p.date, value: p.value, avg: avg[i]!.mean }))
  const overall = mean(points.map((p) => p.value))
  const values = points.map((p) => p.value)
  const nice = values.length ? niceScale(Math.min(...values), Math.max(...values)) : { ticks: [], domain: [0, 1] as [number, number] }
  const scale: [number, number] = domain ?? nice.domain
  const scaleTicks = domain ? ticks : nice.ticks
  const table = <DataTable rows={[...rows].reverse().map((r) => [shortDate(r.date), `${format(r.value)}${r.avg !== null ? ` · 7-day ${format(r.avg)}` : ''}`])} />
  return (
    <ChartCard title={title} table={table} aside={overall !== null && points.length >= 2 ? `Avg ${format(overall)}` : undefined}>
      {points.length < 2 ? (
        <p className="py-8 text-center text-[15px] text-muted">{empty ?? 'No data in this range yet.'}</p>
      ) : (
        <>
          <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded" style={{ background: color }} />
              7-day average
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-muted/55" />
              Each day
            </span>
          </div>
          <div className="h-52" role="img" aria-label={`${title} from ${shortDate(points[0]!.date)} to ${shortDate(points.at(-1)!.date)}, averaging ${format(overall!)}`}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={C.grid} />
                <XAxis dataKey="date" tickFormatter={shortDate} tick={tick} axisLine={false} tickLine={false} minTickGap={24} tickMargin={8} padding={{ left: 12 }} />
                <YAxis tick={tick} axisLine={false} tickLine={false} width={44} domain={scale} ticks={scaleTicks} allowDataOverflow tickFormatter={tickLabel} />
                <Tooltip
                  cursor={{ stroke: C.ink, strokeDasharray: '3 3' }}
                  content={({ active, payload }) => {
                    const r = payload?.[0]?.payload as (typeof rows)[number] | undefined
                    return active && r ? <TooltipBox label={shortDate(r.date)} value={format(r.value)} extra={r.avg !== null ? `7-day ${format(r.avg)}` : undefined} /> : null
                  }}
                />
                <Scatter dataKey="value" fill={color} fillOpacity={0.4} shape={(p: { cx?: number; cy?: number }) => <circle cx={p.cx} cy={p.cy} r={2.5} fill={C.dot} />} isAnimationActive={false} />
                <Line type="monotone" dataKey="avg" stroke={color} strokeWidth={2.5} dot={false} connectNulls activeDot={{ r: 5, fill: color, stroke: C.surface, strokeWidth: 2 }} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </ChartCard>
  )
}

/** Columns over time (e.g. workouts per week). */
/** `data` null means still loading: the card keeps its size with a placeholder. */
export function ColumnChart({ title, data, format }: { title: string; data: { label: string; value: number }[] | null; format: (v: number) => string }) {
  const table = <DataTable rows={[...(data ?? [])].reverse().map((d) => [d.label, format(d.value)])} />
  const { ticks, domain } = niceScale(0, Math.max(0, ...(data ?? []).map((d) => d.value)), 4)
  return (
    <ChartCard title={title} table={table} loading={!data}>
      {!data ? (
        <Bone className="block h-48 w-full rounded-lg" />
      ) : data.length === 0 ? (
        <p className="py-8 text-center text-[15px] text-muted">No data in this range yet.</p>
      ) : (
        <div className="h-48" role="img" aria-label={`${title}, ${data.length} bars`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap={3}>
              <CartesianGrid vertical={false} stroke={C.grid} />
              <XAxis dataKey="label" tick={tick} axisLine={false} tickLine={false} minTickGap={16} tickMargin={8} />
              <YAxis tick={tick} axisLine={false} tickLine={false} width={44} domain={domain} ticks={ticks} tickFormatter={tickLabel} />
              <Tooltip
                cursor={{ fill: C.grid }}
                content={({ active, payload }) =>
                  active && payload?.[0] ? (
                    <TooltipBox label={String(payload[0].payload.label)} value={format(Number(payload[0].value))} />
                  ) : null
                }
              />
              <Bar dataKey="value" fill="var(--stone)" radius={[5, 5, 0, 0]} isAnimationActive={false}>
                {data.map((d, i) => (
                  <Cell key={d.label + i} fill={i === data.length - 1 ? 'var(--accent)' : 'var(--stone)'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartCard>
  )
}

/** Magnitudes by category, sorted, with values labelled at the bar ends. */
export function RankedBars({ title, data, format, empty }: { title: string; data: { label: string; value: number }[] | null; format: (v: number) => string; empty: string }) {
  const table = <DataTable rows={(data ?? []).map((d) => [d.label, format(d.value)])} />
  return (
    <ChartCard title={title} table={table} loading={!data}>
      {!data ? (
        <div className="flex flex-col gap-[14px] py-2">
          {[0.9, 0.7, 0.55, 0.4].map((w) => <Bone key={w} className="block h-4 rounded-md" style={{ width: `${w * 100}%` }} />)}
        </div>
      ) : data.length === 0 ? (
        <p className="py-8 text-center text-[15px] text-muted">{empty}</p>
      ) : (
        <div style={{ height: data.length * 30 + 8 }} role="img" aria-label={`${title}: ${data.map((d) => `${d.label} ${format(d.value)}`).join(', ')}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} layout="vertical" margin={{ top: 0, right: 32, bottom: 0, left: 0 }} barCategoryGap={4}>
              <XAxis type="number" hide allowDecimals={false} />
              <YAxis type="category" dataKey="label" tick={tick} axisLine={false} tickLine={false} width={96} />
              <Bar dataKey="value" fill={C.mark} radius={[0, 4, 4, 0]} isAnimationActive={false}>
                <LabelList dataKey="value" position="right" fill={C.fg} fontSize={12} formatter={(v) => format(Number(v))} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartCard>
  )
}

/** A week's working sets on the body, with the ranked list behind the Table chip. Empty keeps a plain line. */
export function MuscleCard({ week }: { week: { counts: Record<string, number>; exercises: Record<string, { name: string; sets: number }[]> } | undefined }) {
  const rows = Object.entries(week?.counts ?? {}).sort((a, b) => b[1] - a[1])
  const table = <DataTable rows={rows.map(([m, n]) => [capitalise(m), String(n)])} />
  return (
    <ChartCard title="Muscles worked" table={table}>
      {rows.length === 0 ? (
        <p className="py-8 text-center text-[15px] text-muted">No working sets this week.</p>
      ) : (
        <MuscleMap counts={week!.counts} exercises={week!.exercises} label="Muscles worked this week" />
      )}
    </ChartCard>
  )
}
