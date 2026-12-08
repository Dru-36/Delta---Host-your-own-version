import type { HealthspanContribution, Sex } from '../../domain/health'
import { fitnessCategory, vo2maxPercentile } from '../../domain/health/fitnessLevel'
import { addDays, parseLocalDate, type LocalDate } from '../../domain/dates'
import { formatRange } from '../workout/format'
import { hm } from './format'

/** "19 – 25 Oct" for the week starting `monday`; "28 Sep – 4 Oct" across a month. */
export function weekLabel(monday: LocalDate): string {
  return formatRange(parseLocalDate(monday), parseLocalDate(addDays(monday, 6)))
}

/** "1.6 years younger", "0.4 years older", "About your age". */
export function deltaWords(delta: number): string {
  const t = Math.abs(delta).toFixed(1)
  if (t === '0.0') return 'About your age'
  return `${t} ${t === '1.0' ? 'year' : 'years'} ${delta < 0 ? 'younger' : 'older'}`
}

const CAT = { poor: 'poor', fair: 'fair', good: 'good', excellent: 'excellent', superior: 'superior' } as const

const NAME: Record<HealthspanContribution['key'], string> = {
  vo2max: 'VO₂ max',
  restingHr: 'Resting heart rate',
  steps: 'Steps',
  sleepHours: 'Sleep',
  sri: 'Sleep consistency',
  zone13: 'Moderate cardio',
  zone45: 'Vigorous cardio',
  strength: 'Strength training',
  leanMass: 'Lean mass',
}

/** Your 6-month value for one signal, in plain units. */
export function driverValue(c: HealthspanContribution, who?: { age: number; sex: Sex }, estimated = false): string {
  const v = c.value
  switch (c.key) {
    case 'vo2max': {
      if (estimated) return `${Math.round(v)} ml/kg/min · from your resting heart rate`
      const base = `${v.toFixed(1)} mL/kg/min`
      return who ? `${base} · ${CAT[fitnessCategory(vo2maxPercentile(v, who.age, who.sex))]} for your age` : base
    }
    case 'restingHr':
      return `${Math.round(v)} bpm`
    case 'steps':
      return `${(Math.round(v / 100) * 100).toLocaleString()} a day`
    case 'sleepHours':
      return `${hm(v * 60)} a night`
    case 'sri':
      return `Regularity ${Math.round(v)} of 100`
    case 'zone13':
    case 'zone45':
    case 'strength':
      return `${Math.round(v)} min a week`
    case 'leanMass':
      return `Fat-free mass index ${v.toFixed(1)}`
  }
}

export const driverName = (c: HealthspanContribution) => NAME[c.key]

/** "−2.1 yrs", "+0.5 yrs", "0.0 yrs". */
export function driverYears(years: number): string {
  const t = Math.abs(years).toFixed(1)
  return `${t === '0.0' ? '' : years < 0 ? '−' : '+'}${t} yrs`
}

/** "0.8×", "−0.4×". */
export const paceText = (pace: number) => `${pace < 0 ? '−' : ''}${Math.abs(pace).toFixed(1)}×`

/** One sentence on the fitted pace (unclamped). */
export function paceSentence(pace: number): string {
  const t = Math.abs(pace).toFixed(1)
  const moved = t === '0.0' ? 'held steady' : `${pace < 0 ? 'fell' : 'rose'} ${t} ${t === '1.0' ? 'year' : 'years'} for every calendar year`
  return `Over the last 6 weeks your Pulse Age ${moved}. Below 1.0× is slower than time.`
}

/** Spoken label for the ruler. */
export function paceLabel(pace: number): string {
  const t = paceText(pace).replace('×', ' times').replace('−', 'minus ')
  const how = pace < 0.95 ? 'aging slower than the calendar' : pace > 1.05 ? 'aging faster than the calendar' : 'aging with the calendar'
  return `Pace of aging ${t}: you are ${how}`
}
