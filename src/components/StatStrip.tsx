import { Bone } from './Skeleton'

const UNIT = /(\bh\b|\bmin\b|\bkg\b|\bt\b|%)/

/**
 * A figure with its units set small and muted beside it: "1 h 04 min", "18.6 t", "21%". Keeps a
 * long-form value narrow enough for a third of a phone's width. Put it inside a `figure` element.
 */
export function Figure({ text, unitClass = 'text-[15px]' }: { text: string; unitClass?: string }) {
  return (
    <>
      {text.split(UNIT).map((part, i) =>
        UNIT.test(part) ? (
          <span key={i} className={`font-sans text-muted ${unitClass}`}>
            {part === '%' ? part : ` ${part}`}
          </span>
        ) : part.trim() === '' ? null : (
          // A number after a unit ("1 h 04") keeps its space.
          <span key={i}>{i > 0 ? ` ${part.trim()}` : part.trim()}</span>
        ),
      )}
    </>
  )
}

/**
 * One card cut into equal cells by hairlines, each a figure over a one-line label. Used for a
 * workout's Duration, Volume and Sets. A null value shows a bone while loading.
 */
export function StatStrip({ stats }: { stats: { value: string | number | null; label: string }[] }) {
  return (
    <div className="tabular grid rounded-2xl border border-line bg-surface text-center" style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}>
      {stats.map((s) => (
        <div key={s.label} className="min-w-0 px-1 py-3.5 not-first:border-l not-first:border-line">
          <div className="figure text-[28px] leading-[1.1] whitespace-nowrap">{s.value == null ? <Bone className="mx-auto w-14" /> : <Figure text={String(s.value)} />}</div>
          <div className="eyebrow mt-1 whitespace-nowrap">{s.label}</div>
        </div>
      ))}
    </div>
  )
}
