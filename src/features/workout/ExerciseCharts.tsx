import { useMemo, useState } from 'react'
import { chip } from '../../components/ui'
import { toLocalDate } from '../../domain/dates'
import { exerciseSeries, inRange, type ExercisePoint, type Range } from '../../domain/workout/series'
import { TrendChart } from '../progress/charts'
import type { ExerciseDetail } from './exerciseDetailData'
import { formatDuration, formatVolume } from './format'

const kg = (v: number) => `${Math.round(v * 10) / 10} kg`

/** Charts tab of the exercise screen. Loaded on demand with Recharts. */
export default function ExerciseCharts({ detail }: { detail: ExerciseDetail }) {
  const [range, setRange] = useState<Range>('3M')
  const tracking = detail.exercise.tracking_type
  const all = useMemo(
    () => exerciseSeries([...detail.history].reverse().map((h) => ({ date: h.date, sets: h.sets })), tracking),
    [detail.history, tracking],
  )
  const points = inRange(all, range, toLocalDate())
  const series = (key: keyof ExercisePoint) =>
    points.filter((p) => p[key] !== null).map((p) => ({ date: p.date, value: p[key] as number }))

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        {(['1M', '3M', '1Y', 'ALL'] as Range[]).map((r) => (
          <button key={r} className={chip(range === r)} onClick={() => setRange(r)}>
            {r === 'ALL' ? 'All' : r}
          </button>
        ))}
      </div>
      {tracking === 'weight_reps' && (
        <>
          <TrendChart title="Estimated 1RM" points={series('e1rm')} format={kg} />
          <TrendChart title="Top set weight" points={series('topWeight')} format={kg} />
          <TrendChart title="Session volume" points={series('volume')} format={formatVolume} />
        </>
      )}
      {tracking === 'bodyweight' && (
        <>
          <TrendChart title="Most reps in a set" points={series('topReps')} format={(v) => `${v} reps`} />
          {series('topWeight').some((p) => p.value > 0) && (
            <TrendChart title="Most added weight" points={series('topWeight').filter((p) => p.value > 0)} format={kg} />
          )}
        </>
      )}
      {tracking === 'cardio' && (
        <>
          <TrendChart title="Distance" points={series('distanceKm')} format={(v) => `${Math.round(v * 100) / 100} km`} />
          <TrendChart title="Duration" points={series('durationSeconds')} format={(v) => formatDuration(v)} />
          <TrendChart title="Pace" points={series('paceMinPerKm')} format={(v) => `${formatDuration(v * 60)} /km`} />
        </>
      )}
    </div>
  )
}
