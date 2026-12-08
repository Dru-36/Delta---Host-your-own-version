import { parseLocalDate } from '../../domain/dates'
import { formatDate } from '../workout/format'

/** A step of 1, 2 or 5 times a power of ten that is at least `raw`. */
function niceStep(raw: number): number {
  const pow = 10 ** Math.floor(Math.log10(raw))
  const f = raw / pow
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow
}

/** Round-number ticks that enclose [min, max], about `count` of them, and the domain they span. */
export function niceScale(min: number, max: number, count = 5): { ticks: number[]; domain: [number, number] } {
  if (max <= min) max = min + 1
  const step = niceStep((max - min) / Math.max(1, count - 1))
  const lo = Math.floor(min / step + 1e-9) * step
  const hi = Math.ceil(max / step - 1e-9) * step
  const ticks: number[] = []
  for (let v = lo; v <= hi + step / 1e6; v += step) ticks.push(Math.round(v / step) * step)
  return { ticks, domain: [ticks[0]!, ticks.at(-1)!] }
}

/** An axis label: 1200 reads "1.2k", 7000 reads "7k"; smaller numbers keep their digits. */
export function tickLabel(v: number): string {
  const a = Math.abs(v)
  if (a >= 1000) return `${Math.round((v / 1000) * 10) / 10}k`
  return String(Math.round(v * 10) / 10)
}

/** "31 Oct", with the year when it isn't this one. */
export const dayLabel = (d: string) => formatDate(parseLocalDate(d), { weekday: false })
