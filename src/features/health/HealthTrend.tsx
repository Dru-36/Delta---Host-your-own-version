import { useState } from 'react'
import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts'
import { chip } from '../../components/ui'
import { shortDate } from '../../domain/dates'
import { mean } from '../../domain/health/days'
import { rollingMean } from '../../domain/health/rolling'

const tick = { fill: 'var(--muted)', fontSize: 11 }

/** A trend of one series (30 days on the detail screens). Loaded on demand (Recharts). Days without a value are left out. */
export default function HealthTrend({
  title,
  points,
  color,
  format,
  domain,
  ticks,
}: {
  title: string
  points: { date: string; value: number | null }[]
  color: string
  format: (v: number) => string
  domain?: [number, number]
  ticks?: number[]
}) {
  const [asTable, setAsTable] = useState(false)
  const pts = points.flatMap((p) => (p.value == null ? [] : [{ date: p.date, value: p.value }]))
  const avg = rollingMean(pts)
  const rows = pts.map((p, i) => ({ date: p.date, value: p.value, avg: avg[i]!.mean }))
  const overall = mean(pts.map((p) => p.value))
  const enough = pts.length >= 2
  return (
    <section className="card" aria-label={title}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <h3 className="eyebrow">{title}</h3>
          {overall !== null && enough && <span className="tabular text-[15px] text-muted">Avg {format(overall)}</span>}
        </div>
        <button className={`${chip(asTable)} disabled:opacity-40`} disabled={!enough} onClick={() => setAsTable(!asTable)} aria-pressed={asTable}>
          Table
        </button>
      </div>
      {!enough ? (
        <p className="py-8 text-center text-[15px] text-muted">Scores appear after a few nights of data.</p>
      ) : asTable ? (
        <div className="max-h-64 overflow-y-auto">
          <table className="w-full text-[15px]">
            <tbody>
              {[...rows].reverse().map((r) => (
                <tr key={r.date} className="border-b border-line last:border-0">
                  <td className="py-1.5 text-muted">{shortDate(r.date)}</td>
                  <td className="tabular py-1.5 text-right">
                    {format(r.value)}
                    {r.avg !== null ? ` · 7-day ${format(r.avg)}` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded" style={{ background: color }} />
              7-day average
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-stone" />
              Each day
            </span>
          </div>
          <div className="h-52" role="img" aria-label={`${title} from ${shortDate(pts[0]!.date)} to ${shortDate(pts.at(-1)!.date)}, averaging ${format(overall!)}`}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                <XAxis dataKey="date" tickFormatter={shortDate} tick={tick} axisLine={false} tickLine={false} minTickGap={24} tickMargin={8} />
                <YAxis
                  tick={tick}
                  axisLine={false}
                  tickLine={false}
                  width={44}
                  domain={domain ?? ['auto', 'auto']}
                  ticks={ticks}
                  allowDataOverflow={!!domain}
                  tickFormatter={(v: number) => (v >= 1000 ? `${v / 1000}k` : String(Math.round(v)))}
                />
                <Tooltip
                  cursor={{ stroke: 'var(--muted)', strokeDasharray: '3 3' }}
                  content={({ active, payload }) => {
                    const r = payload?.[0]?.payload as (typeof rows)[number] | undefined
                    return active && r ? (
                      <div className="rounded-xl border border-line bg-surface px-3 py-2 text-[13px]">
                        <div className="text-muted">{shortDate(r.date)}</div>
                        <div className="tabular font-semibold text-fg">{format(r.value)}</div>
                        {r.avg !== null && <div className="tabular text-muted">7-day {format(r.avg)}</div>}
                      </div>
                    ) : null
                  }}
                />
                <Scatter dataKey="value" shape={(p: { cx?: number; cy?: number }) => <circle cx={p.cx} cy={p.cy} r={2.5} fill="var(--stone)" />} isAnimationActive={false} />
                <Line type="monotone" dataKey="avg" stroke={color} strokeWidth={2.5} dot={false} connectNulls activeDot={{ r: 5, fill: color, stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </section>
  )
}
