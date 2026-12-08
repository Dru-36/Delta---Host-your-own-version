import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { PageHeader } from '../../components/PageHeader'
import { Sheet } from '../../components/Sheet'
import { showToast } from '../../components/toast'
import { btn, card, input } from '../../components/ui'
import { toLocalDate } from '../../domain/dates'
import { dayLabel as shortDate } from '../progress/axis'
import { parseAmount } from '../../domain/amount'
import { Measurements } from './Measurements'
import { BodyError, setWeight } from './ops'
import { useBody, useScaleReadings } from './queries'

const kg1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1)

/** Weigh-ins and tape measurements. Every reading next to the trend, newest first. Add a missed day, correct one, or remove it. */
export function WeightScreen() {
  const today = toLocalDate()
  const body = useBody(today)
  const scale = useScaleReadings()
  const [edit, setEdit] = useState<{ date: string; kg: string; isNew: boolean } | null>(null)
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'measurements' ? 'measurements' : 'weigh-ins'
  if (!body) return null
  const rows = [...body.series].reverse().filter((p) => p.weight !== null)

  return (
    <div className="flex flex-col gap-[18px]">
      <PageHeader
        title="Body"
        trailing={tab === 'weigh-ins' ? <button className={btn.ghost} onClick={() => setEdit({ date: today, kg: '', isNew: true })}>+ Add</button> : undefined}
      />
      <div role="tablist" aria-label="Body" className="segment grid h-12 grid-cols-2 rounded-xl p-1">
        {([['weigh-ins', 'Weigh-ins'], ['measurements', 'Measurements']] as const).map(([t, label]) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            className={`press rounded-lg text-[15px] ${tab === t ? 'segment-on font-semibold' : 'font-medium text-muted'}`}
            onClick={() => setParams(t === 'weigh-ins' ? {} : { tab: t }, { replace: true })}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'weigh-ins' && rows.length === 0 && <p className="rounded-2xl bg-surface-2 px-4 py-3.5 text-muted">No weigh-ins yet. Weigh yourself in the morning, after the toilet and before eating.</p>}
      {tab === 'weigh-ins' && rows.length > 0 && (
        <ul className={`${card} divide-y divide-line py-1`}>
          <li className="eyebrow grid grid-cols-[1fr_5rem_5rem] py-2">
            <span>Date</span><span className="text-right">Reading</span><span className="text-right">Trend</span>
          </li>
          {rows.map((p) => {
            const fromScale = scale?.get(p.date)
            const cells = (
              <>
                <span>
                  {p.date === today ? 'Today' : shortDate(p.date)}
                  {fromScale && (
                    <span className="block text-[13px] font-normal text-muted">
                      from your scale{fromScale.fatPct != null ? ` · ${fromScale.fatPct.toFixed(1)}% fat` : ''}
                    </span>
                  )}
                </span>
                <span className="figure text-right text-xl">{kg1(p.weight!)}</span>
                <span className="text-right text-muted">{kg1(p.trend)}</span>
              </>
            )
            const grid = 'tabular grid min-h-12 w-full grid-cols-[1fr_5rem_5rem] items-center text-left'
            // A scale reading comes from Fitbit: there is nothing here to edit or remove.
            return (
              <li key={p.date}>
                {fromScale ? (
                  <div className={`${grid} py-1`}>{cells}</div>
                ) : (
                  <button className={grid} aria-label={`Edit ${shortDate(p.date)}`} onClick={() => setEdit({ date: p.date, kg: String(p.weight), isNew: false })}>
                    {cells}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {tab === 'weigh-ins' && (
        <p className="text-[13px] text-muted">
          The trend smooths out day-to-day water swings: each reading moves it 10 % of the way. Missed days just carry it forward.
        </p>
      )}
      {tab === 'measurements' && <Measurements />}
      {edit && <EditWeight {...edit} onClose={() => setEdit(null)} />}
    </div>
  )
}

function EditWeight({ date: initialDate, kg: initialKg, isNew, onClose }: { date: string; kg: string; isNew: boolean; onClose: () => void }) {
  const [date, setDate] = useState(initialDate)
  const [kg, setKg] = useState(initialKg)
  const [error, setError] = useState<string | null>(null)
  const save = async (value: number | null) => {
    try {
      await setWeight(date, value)
      onClose()
    } catch (e) {
      setError(e instanceof BodyError ? e.message : String(e))
    }
  }
  return (
    <Sheet open onClose={onClose} title={isNew ? 'Add a weigh-in' : `Weigh-in · ${shortDate(date)}`}>
      <div className="flex flex-col gap-3 px-5 pb-5">
        {isNew && (
          <label className="flex flex-col gap-1">
            <span className="text-[15px] text-muted">Date</span>
            <input type="date" className={input} aria-label="Date" value={date} max={toLocalDate()} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </label>
        )}
        <label className="flex flex-col gap-1">
          <span className="text-[15px] text-muted">Weight (kg)</span>
          <input autoFocus className={`${input} figure text-2xl`} inputMode="decimal" aria-label="Weight (kg)" value={kg}
            onChange={(e) => setKg(e.target.value.replace(/[^\d.,]/g, ''))} onFocus={(e) => e.target.select()} />
        </label>
        {error && <p className="text-danger" role="alert">{error}</p>}
        <button className={btn.primary} disabled={parseAmount(kg) === null} onClick={() => void save(parseAmount(kg))}>Save</button>
        {!isNew && (
          <button
            className={btn.danger}
            onClick={async () => {
              const was = parseAmount(initialKg)
              await save(null)
              if (was !== null) showToast(`Removed ${shortDate(date)} weigh-in`, () => setWeight(date, was))
            }}
          >
            Remove this weigh-in
          </button>
        )}
      </div>
    </Sheet>
  )
}
