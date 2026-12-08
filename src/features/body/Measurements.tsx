import { useMemo, useState } from 'react'
import { Sheet } from '../../components/Sheet'
import { showToast } from '../../components/toast'
import { btn, card, input } from '../../components/ui'
import { MEASUREMENT_SITES, type BodyMeasurement, type MeasurementSite } from '../../db/types'
import { parseAmount } from '../../domain/amount'
import { latestBySite } from '../../domain/body/measurements'
import { toLocalDate } from '../../domain/dates'
import { dayLabel as shortDate } from '../progress/axis'
import { cm1, SITE_LABEL } from './measurementSites'
import { BodyError, saveMeasurements, type MeasurementValues } from './ops'
import { useMeasurements } from './queries'

/** Tape measurements: add a day, and open any past day to correct or clear a reading. */
export function Measurements() {
  const rows = useMeasurements()
  const today = toLocalDate()
  const [open, setOpen] = useState<{ date: string; isNew: boolean } | null>(null)
  const days = useMemo(() => {
    const byDate = new Map<string, BodyMeasurement[]>()
    for (const r of rows ?? []) byDate.set(r.date, [...(byDate.get(r.date) ?? []), r])
    return [...byDate].sort((a, b) => b[0].localeCompare(a[0]))
  }, [rows])
  if (!rows) return null

  return (
    <section aria-labelledby="measurements-h" className="flex flex-col gap-[18px]">
      <h2 id="measurements-h" className="sr-only">Measurements</h2>
      <button className={btn.secondary} onClick={() => setOpen({ date: today, isNew: true })}>Add measurements</button>
      {days.length === 0 && <p className="rounded-2xl bg-surface-2 px-4 py-3.5 text-muted">No measurements yet. Measure at the same spot each time, relaxed, in the morning.</p>}
      {days.length > 0 && (
        <ul className="flex flex-col gap-2">
          {days.map(([date, list]) => (
            <li key={date}>
              <button className={`${card} press block min-h-12 w-full text-left`} aria-label={`Measurements ${shortDate(date)}`} onClick={() => setOpen({ date, isNew: false })}>
                <span className="figure block text-[22px]">{date === today ? 'Today' : shortDate(date)}</span>
                <span className="tabular block text-[15px] text-muted">
                  {MEASUREMENT_SITES.flatMap((s) => {
                    const r = list.find((x) => x.site === s)
                    return r ? [`${SITE_LABEL[s]} ${cm1(r.cm)}`] : []
                  }).join(' · ')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && <EditMeasurements key={open.date + open.isNew} rows={rows} {...open} onClose={() => setOpen(null)} />}
    </section>
  )
}

const SINGLES: MeasurementSite[] = ['waist', 'chest', 'hips', 'neck', 'shoulders']
const PAIRS: [MeasurementSite, MeasurementSite][] = [['arm_left', 'arm_right'], ['thigh_left', 'thigh_right'], ['calf_left', 'calf_right']]

/**
 * A new day starts with empty fields that show the last reading as a placeholder: typing sets a site,
 * leaving it empty leaves it alone, so an old value is never saved under a new date by accident.
 * An existing day shows its own values; clearing one removes it.
 */
function EditMeasurements({ rows, date: initialDate, isNew, onClose }: { rows: BodyMeasurement[]; date: string; isNew: boolean; onClose: () => void }) {
  const latest = useMemo(() => latestBySite(rows), [rows])
  const [date, setDate] = useState(initialDate)
  const held = useMemo(() => {
    const m = new Map<MeasurementSite, number>()
    for (const r of rows) if (r.date === date) m.set(r.site, r.cm)
    return m
  }, [rows, date])
  const [text, setText] = useState<Partial<Record<MeasurementSite, string>>>(() =>
    isNew ? {} : Object.fromEntries(rows.filter((r) => r.date === initialDate).map((r) => [r.site, cm1(r.cm)])),
  )
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    const values: MeasurementValues = {}
    for (const site of MEASUREMENT_SITES) {
      const t = (text[site] ?? '').trim()
      const was = held.get(site) ?? null
      if (t === '') {
        if (!isNew && was !== null) values[site] = null
        continue
      }
      const n = parseAmount(t)
      if (n === null) return setError(`${SITE_LABEL[site]} needs a number in cm.`)
      if (Math.round(n * 10) / 10 !== was) values[site] = n
    }
    if (Object.keys(values).length === 0) return onClose()
    try {
      const before = await saveMeasurements(date, values)
      onClose()
      const removed = Object.values(values).every((v) => v === null)
      showToast(removed ? 'Measurement removed' : 'Measurements saved', () => saveMeasurements(date, before))
    } catch (e) {
      setError(e instanceof BodyError ? e.message : String(e))
    }
  }

  const field = (site: MeasurementSite) => (
    <label key={site} className="flex min-w-0 flex-col gap-1">
      <span className="eyebrow">{SITE_LABEL[site]}</span>
      <input className={`${input} tabular`} inputMode="decimal" aria-label={`${SITE_LABEL[site]} in cm`} value={text[site] ?? ''}
        placeholder={latest.has(site) ? cm1(latest.get(site)!.cm) : 'cm'}
        onChange={(e) => setText({ ...text, [site]: e.target.value.replace(/[^\d.,]/g, '') })} />
    </label>
  )

  return (
    <Sheet open onClose={onClose} title={isNew ? 'Measurements' : `Measurements · ${shortDate(date)}`}>
      <div className="flex flex-col gap-3 px-5 pb-5">
        {isNew && (
          <label className="flex flex-col gap-1">
            <span className="text-[15px] text-muted">Date</span>
            <input type="date" className={input} aria-label="Measurement date" value={date} max={toLocalDate()} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </label>
        )}
        <p className="text-[15px] text-muted">In cm. The grey number is your last reading; type only what you measured.</p>
        {SINGLES.map(field)}
        {PAIRS.map(([l, r]) => (
          <div key={l} className="grid grid-cols-2 gap-3">{field(l)}{field(r)}</div>
        ))}
        {error && <p className="text-danger" role="alert">{error}</p>}
        <button className={btn.primary} onClick={() => void save()}>Save</button>
      </div>
    </Sheet>
  )
}
