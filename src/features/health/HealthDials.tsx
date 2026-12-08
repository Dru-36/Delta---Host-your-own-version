import { Dial } from '../../components/Dial'
import { bandColor, dialLabel } from '../../components/dialMath'
import type { HealthScores } from '../../domain/health'
import type { LocalDate } from '../../domain/dates'
import { healthPath } from './format'

interface P {
  scores: HealthScores | null
  date: LocalDate
  /** Links to the detail screen (Today). Omit on the detail screens themselves. */
  link?: boolean
  size?: 'sm' | 'lg'
}

export function SleepDial({ scores, date, link, size }: P) {
  const v = scores?.sleep.performance ? Math.round(scores.sleep.performance.score) : null
  return (
    <Dial label="Sleep" color="var(--sleep)" value={v} max={100} unit="%" size={size} caption={link ? undefined : 'Sleep performance'} to={link ? healthPath('sleep', date) : undefined}
      ariaLabel={dialLabel('Sleep', { value: v == null ? null : String(v), percent: true })} />
  )
}

export function RecoveryDial({ scores, date, link, size }: P) {
  const r = scores?.recovery
  // Too few nights (or a gap) is calibrating; a missing night once calibrated is simply no data.
  const calibrating = r?.status === 'calibrating' && (r.nights < r.needed || r.reason === 'stale-baseline') ? { nights: Math.min(r.nights, r.needed), needed: r.needed } : null
  const scored = r?.status === 'scored' ? r : null
  const v = scored ? Math.round(scored.score) : null
  return (
    <Dial label="Recovery" color={scored ? bandColor(scored.band) : 'var(--surface-2)'} value={v} max={100} unit="%" size={size} caption={link ? undefined : 'Recovery'} calibrating={calibrating}
      to={link ? healthPath('recovery', date) : undefined}
      ariaLabel={dialLabel('Recovery', { value: v == null ? null : String(v), percent: true, band: scored?.band, calibrating: calibrating ?? undefined })} />
  )
}

export function StrainDial({ scores, date, link, size }: P) {
  const s = scores?.strain
  const v = s?.value ?? null
  const text = v == null ? null : v.toFixed(1)
  return (
    <Dial label="Strain" color="var(--strain)" value={v} text={text ?? undefined} max={21} size={size} caption={link ? undefined : 'Strain'} target={v == null ? null : s!.target} to={link ? healthPath('strain', date) : undefined}
      ariaLabel={dialLabel('Strain', { value: text, max: 21, target: v == null ? null : s!.target })} />
  )
}
