import { useState } from 'react'
import { MuscleMap } from '../../components/MuscleMap'
import { chip, card } from '../../components/ui'
import type { FinishSummary } from '../../domain/workout/summary'
import { capitalise } from './format'

const sets = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

/** Working sets per muscle for one workout, on the finish summary and a past workout: the body, or the list. Nothing when empty. */
export function MusclesWorked({ muscles }: { muscles: FinishSummary['muscles'] }) {
  const [asList, setAsList] = useState(false)
  if (muscles.length === 0) return null
  return (
    <section className={card}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="eyebrow">Muscles worked</h2>
        <button className={chip(asList)} onClick={() => setAsList(!asList)} aria-pressed={asList}>
          List
        </button>
      </div>
      {asList ? (
        <ul className="tabular mt-1">
          {muscles.map((m) => (
            <li key={m.muscle} className="flex justify-between py-0.5 text-sm">
              <span>{capitalise(m.muscle)}</span>
              <span className="font-data text-muted">
                {sets(m.sets)} {m.sets === 1 ? 'set' : 'sets'}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-2">
          <MuscleMap counts={Object.fromEntries(muscles.map((m) => [m.muscle, m.sets]))} />
        </div>
      )}
    </section>
  )
}
