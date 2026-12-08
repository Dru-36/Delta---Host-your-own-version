import { epochDay } from './days'

export interface DayValue {
  date: string
  value: number
}

/**
 * The mean of each day's trailing window of `days` calendar days (the day itself and the
 * `days − 1` before it), by date rather than by position, so missing days don't stretch the
 * window. Null until the window holds `minValues` readings, so a lone night isn't drawn as a trend.
 * Points must be in date order.
 */
export function rollingMean(points: readonly DayValue[], days = 7, minValues = 3): { date: string; mean: number | null }[] {
  const out: { date: string; mean: number | null }[] = []
  let start = 0
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const day = epochDay(points[i]!.date)
    sum += points[i]!.value
    while (epochDay(points[start]!.date) <= day - days) sum -= points[start++]!.value
    const n = i - start + 1
    out.push({ date: points[i]!.date, mean: n >= minValues ? sum / n : null })
  }
  return out
}
