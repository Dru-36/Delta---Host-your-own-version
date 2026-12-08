import { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { PageHeader } from '../../components/PageHeader'
import { btn, chip, input } from '../../components/ui'
import { db } from '../../db/db'
import type { Exercise, TrackingType } from '../../db/types'
import { capitalise } from './format'
import { MUSCLES } from './ExercisePicker'
import { createExercise, setExerciseArchived, updateExercise, type ExerciseFields } from './ops'

const EQUIPMENT = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'kettlebell', 'ez bar', 'other']
const TRACKING: { value: TrackingType; label: string; fields: string }[] = [
  { value: 'weight_reps', label: 'Weight & reps', fields: 'kg and reps' },
  { value: 'bodyweight', label: 'Bodyweight', fields: 'reps, optional added or assisted kg' },
  { value: 'cardio', label: 'Cardio / timed', fields: 'minutes and km' },
]

export function ExerciseForm() {
  const { id } = useParams()
  const isNew = id === undefined
  const existing = useLiveQuery(() => (id ? db.exercise.get(id) : undefined), [id])
  if (!isNew && existing === undefined) return null
  return <Form key={id ?? 'new'} existing={existing ?? null} />
}

function Form({ existing }: { existing: Exercise | null }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const editable = !existing || existing.is_custom
  const [f, setF] = useState<ExerciseFields>(
    existing ?? {
      name: params.get('name') ?? '',
      tracking_type: 'weight_reps',
      primary_muscle: 'chest',
      secondary_muscles: [],
      equipment: 'barbell',
    },
  )
  const [error, setError] = useState<string | null>(null)
  // A second tap mid-save would pass the name check too and create the exercise twice.
  const [saving, setSaving] = useState(false)

  const save = async () => {
    if (!f.name.trim()) return setError('Give the exercise a name.')
    setSaving(true)
    try {
      const clash = (await db.exercise.toArray()).find(
        (e) => e.deleted_at === null && e.id !== existing?.id && e.name.toLowerCase() === f.name.trim().toLowerCase(),
      )
      if (clash) return setError('An exercise with this name already exists.')
      if (existing) await updateExercise(existing.id, { ...f, name: f.name.trim() })
      else await createExercise(f)
      navigate(-1)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-[18px]">
      <PageHeader title={existing ? (editable ? 'Edit exercise' : existing.name) : 'New exercise'} />

      {!editable && (
        <p className="text-[15px] text-muted">
          Library exercises can’t be edited, but you can archive ones you don’t use to hide them from search.
        </p>
      )}

      <fieldset disabled={!editable} className="flex flex-col gap-[18px] disabled:opacity-70">
        <label className="flex flex-col gap-1.5">
          <span className="eyebrow">Name</span>
          <input className={input} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </label>

        <div>
          <span className="eyebrow">Tracking</span>
          <div className="mt-2 flex flex-col gap-2">
            {TRACKING.map((t) => (
              <button
                key={t.value}
                aria-pressed={f.tracking_type === t.value}
                className={`press min-h-14 rounded-xl border px-4 text-left ${f.tracking_type === t.value ? 'border-accent bg-accent/10' : 'border-line bg-surface'}`}
                onClick={() => setF({ ...f, tracking_type: t.value })}
              >
                <span className={`block font-semibold ${f.tracking_type === t.value ? 'text-accent' : ''}`}>{t.label}</span>
                <span className="block text-[13px] text-muted">Logs {t.fields}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="eyebrow">Primary muscle</span>
          <div className="mt-2 flex flex-wrap gap-2">
            {MUSCLES.map((m) => (
              <button key={m} className={chip(f.primary_muscle === m)} onClick={() => setF({ ...f, primary_muscle: m })}>
                {capitalise(m)}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="eyebrow">Secondary muscles</span>
          <div className="mt-2 flex flex-wrap gap-2">
            {MUSCLES.filter((m) => m !== f.primary_muscle).map((m) => {
              const on = f.secondary_muscles.includes(m)
              return (
                <button
                  key={m}
                  className={chip(on)}
                  onClick={() =>
                    setF({ ...f, secondary_muscles: on ? f.secondary_muscles.filter((x) => x !== m) : [...f.secondary_muscles, m] })
                  }
                >
                  {capitalise(m)}
                </button>
              )
            })}
          </div>
        </div>

        <div>
          <span className="eyebrow">Equipment</span>
          <div className="mt-2 flex flex-wrap gap-2">
            {EQUIPMENT.map((eq) => (
              <button key={eq} className={chip(f.equipment === eq)} onClick={() => setF({ ...f, equipment: eq })}>
                {capitalise(eq)}
              </button>
            ))}
          </div>
        </div>
      </fieldset>

      {error && <p className="text-danger">{error}</p>}
      {editable && (
        <button className={`${btn.primary} h-14`} disabled={saving} onClick={() => void save()}>
          Save
        </button>
      )}
      {existing && (
        <button
          className={btn.secondary}
          onClick={async () => {
            await setExerciseArchived(existing.id, !existing.archived)
            navigate(-1)
          }}
        >
          {existing.archived ? 'Restore from archive' : 'Archive'}
        </button>
      )}
    </div>
  )
}
