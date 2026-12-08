import { useState } from 'react'
import { Link } from 'react-router'
import { parseAmount } from '../../domain/amount'
import { goalRate } from '../../domain/body/maintenance'
import { card } from '../../components/ui'
import { toLocalDate } from '../../domain/dates'
import { BodyError, setWeight } from './ops'
import { useBody, useBodyFat, useProfile } from './queries'

const pct1 = (n: number) => n.toFixed(1)

/** Scale body fat under the weight, with its change over about a month. Nothing without a recent reading. */
function BodyFatRow({ date }: { date: string }) {
  const fat = useBodyFat(date)
  if (!fat) return null
  const c = fat.change
  return (
    <div className="mt-1 border-t border-line pt-2">
      <p className="flex items-baseline gap-1.5 whitespace-nowrap">
        <span className="figure text-[22px] leading-none">
          {pct1(fat.pct)}
          <span className="text-[14px] text-muted">%</span>
        </span>
        <span className="text-[13px] text-muted">body fat</span>
      </p>
      {c !== null && (
        <p className={`tabular text-[13px] whitespace-nowrap ${c < 0 ? 'text-beat' : 'text-muted'}`}>
          {c === 0 ? 'Same this month' : `${c < 0 ? '−' : '+'}${pct1(Math.abs(c))} this month`}
        </p>
      )}
    </div>
  )
}

const kg1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1)
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${kg1(Math.abs(n))}`

/** A weight field until the day's weight is in; then the trend and its 7-day change. */
export function WeighIn({ date }: { date: string }) {
  const body = useBody(date)
  const profile = useProfile()
  const [value, setValue] = useState('')
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!body) return null
  // The planned weekly change for a cut or gain, to read the 7-day change against.
  const goal = profile?.goal ?? 'maintain'
  const plan = goal !== 'maintain' && body.trend ? ((goal === 'cut' ? -1 : 1) * goalRate(goal, profile?.goal_rate_pct) * body.trend) / 100 : null

  const save = async () => {
    const kg = parseAmount(value)
    if (kg === null) return
    try {
      await setWeight(date, kg)
      setValue('')
      setEditing(false)
      setError(null)
    } catch (e) {
      setError(e instanceof BodyError ? e.message : String(e))
    }
  }

  const isToday = date === toLocalDate()
  const open = editing
  const weighed = body.weight !== null
  const toggle = () => {
    setError(null)
    if (open) setEditing(false)
    else {
      setValue(weighed ? String(body.weight) : '')
      setEditing(true)
    }
  }
  return (
    <section aria-label="Weight" className={`${card} flex flex-col gap-1 ${open ? 'col-span-2' : ''}`}>
      <h2 className="eyebrow">Weight</h2>
      {open ? (
        <div className="flex items-baseline gap-3">
          <input
            className="figure min-w-0 flex-1 bg-transparent text-[36px] leading-11 text-fg placeholder:text-ghost focus:outline-none"
            inputMode="decimal"
            aria-label="Weight in kg"
            placeholder="kg"
            value={value}
            autoFocus
            onChange={(e) => setValue(e.target.value.replace(/[^\d.,]/g, ''))}
            onKeyDown={(e) => e.key === 'Enter' && void save()}
          />
          <button className="press hit-y min-h-11 shrink-0 text-[17px] font-semibold text-fg disabled:text-ghost" disabled={parseAmount(value) === null} onClick={() => void save()}>
            Save
          </button>
        </div>
      ) : body.trend !== null ? (
        <>
          <p className="figure text-[36px]">
            {kg1(body.trend)} <span className="font-sans text-[13px] text-muted">kg</span>
          </p>
          {body.weekChange !== null && <p className="tabular text-[13px] text-muted">{signed(body.weekChange)} this week</p>}
        </>
      ) : (
        <p className="figure text-[36px] text-muted" aria-label="No trend yet">–</p>
      )}
      <p className="tabular text-[13px] text-muted">
        {weighed ? `today ${kg1(body.weight!)}` : isToday ? 'Not weighed in today' : 'No weigh-in that day'}
        {plan !== null && !open && <> · plan {signed(plan)}</>}
      </p>
      {!open && <BodyFatRow date={date} />}
      <div className="flex flex-wrap items-center gap-x-3">
        <button className="press hit-y min-h-11 text-[15px] font-semibold text-fg" aria-label={open ? 'Cancel' : weighed ? 'Edit weight' : 'Weigh in'} onClick={toggle}>
          {open ? 'Cancel' : weighed ? 'Edit' : 'Weigh in'}
        </button>
        <Link to="/body/weight" className="press hit-y inline-flex min-h-11 items-center text-[13px] text-muted underline decoration-line underline-offset-4">
          All weigh-ins
        </Link>
      </div>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
    </section>
  )
}
