import { useState, type ReactNode } from 'react'
import { parseAmount } from '../../domain/amount'
import { ACTIVITY } from '../../domain/health/activity'
import { gymOf } from '../../domain/workout/gym'
import { CheckIcon } from '../../components/icons'
import { card, chip, input } from '../../components/ui'
import { saveProfile } from '../body/ops'
import { useProfile } from '../body/queries'

const SLEEP_NEEDS = [
  { min: 420, label: '7h' },
  { min: 450, label: '7½h' },
  { min: 480, label: '8h' },
  { min: 510, label: '8½h' },
  { min: 540, label: '9h' },
]
const BARS = [15, 20]
const ALL_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25]

const label = 'text-[13px] text-muted'

/** A choice chip. A selected one also carries a check, so it never relies on colour alone. */
function Choice({ on, className = '', children, onClick }: { on: boolean; className?: string; children: ReactNode; onClick: () => void }) {
  return (
    <button className={`${chip(on)} ${on ? 'inline-flex items-center justify-center gap-1.5' : ''} ${className}`} aria-pressed={on} onClick={onClick}>
      {on && <CheckIcon className="size-3.5" />}
      {children}
    </button>
  )
}

/** Sex, birth date, height, sleep need and steps goal: the facts behind sleep need, Fitness level, Pulse Age and the Activity card. */
export function ProfileSection() {
  const profile = useProfile()
  const [heightDraft, setHeightDraft] = useState<string | null>(null)
  const [heightError, setHeightError] = useState(false)
  const [stepsDraft, setStepsDraft] = useState<string | null>(null)
  const [stepsError, setStepsError] = useState(false)
  if (profile === undefined) return null

  const heightText = heightDraft ?? (profile?.height_cm != null ? String(profile.height_cm) : '')
  const commitHeight = () => {
    if (heightDraft === null) return
    const cm = parseAmount(heightDraft)
    if (heightDraft.trim() === '') {
      setHeightError(false)
      setHeightDraft(null)
      if (profile?.height_cm != null) void saveProfile({ height_cm: null })
    } else if (cm !== null && cm >= 100 && cm <= 250) {
      setHeightError(false)
      setHeightDraft(null)
      if (cm !== profile?.height_cm) void saveProfile({ height_cm: cm })
    } else setHeightError(true)
  }
  const sleep = profile?.sleep_need_min ?? null

  const stepsText = stepsDraft ?? (profile?.steps_goal != null ? profile.steps_goal.toLocaleString('en-GB') : '')
  const commitSteps = () => {
    if (stepsDraft === null) return
    const n = parseAmount(stepsDraft.replace(/[,\s]/g, ''))
    if (stepsDraft.trim() === '') {
      setStepsError(false)
      setStepsDraft(null)
      if (profile?.steps_goal != null) void saveProfile({ steps_goal: null })
    } else if (n !== null && n >= ACTIVITY.minGoal && n <= ACTIVITY.maxGoal) {
      const goal = Math.round(n)
      setStepsError(false)
      setStepsDraft(null)
      if (goal !== profile?.steps_goal) void saveProfile({ steps_goal: goal })
    } else setStepsError(true)
  }

  return (
    <section className={`${card} flex flex-col gap-3.5`} aria-label="Profile">
      <div className="flex flex-col gap-1">
        <h2 className="eyebrow">Profile</h2>
        <p className="text-[13px] text-muted">Used for your sleep need, Fitness level, Pulse Age and steps goal.</p>
      </div>
      <div className="flex flex-col gap-2">
        <span className={label}>Sex</span>
        <div className="flex flex-wrap gap-2">
          {(['male', 'female'] as const).map((s) => (
            <Choice key={s} on={profile?.sex === s} onClick={() => void saveProfile({ sex: profile?.sex === s ? null : s })}>
              {s === 'male' ? 'Male' : 'Female'}
            </Choice>
          ))}
        </div>
      </div>
      <label className="flex flex-col gap-2">
        <span className={label}>Date of birth</span>
        <input
          type="date"
          className={`${input} tabular`}
          aria-label="Date of birth"
          value={profile?.date_of_birth ?? ''}
          max={new Date().toLocaleDateString('en-CA')}
          onChange={(e) => {
            const v = e.target.value
            if (v === '') void saveProfile({ date_of_birth: null })
            else if (/^\d{4}-\d{2}-\d{2}$/.test(v)) void saveProfile({ date_of_birth: v })
          }}
        />
      </label>
      <div className="flex flex-col gap-2">
        <label htmlFor="profile-height" className={label}>
          Height (cm)
        </label>
        <input
          id="profile-height"
          className={`${input} tabular`}
          inputMode="decimal"
          aria-label="Height in cm"
          aria-invalid={heightError}
          placeholder="175"
          value={heightText}
          onChange={(e) => setHeightDraft(e.target.value)}
          onBlur={commitHeight}
        />
        {heightError && (
          <p className="text-sm text-danger" role="alert">
            Enter a height from 100 to 250 cm.
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <span className={label}>Sleep need</span>
        <div className="flex flex-wrap gap-2">
          <Choice on={sleep === null} onClick={() => void saveProfile({ sleep_need_min: null })}>
            Auto
          </Choice>
          {SLEEP_NEEDS.map((n) => (
            <Choice key={n.min} on={sleep === n.min} className="tabular" onClick={() => void saveProfile({ sleep_need_min: n.min })}>
              {n.label}
            </Choice>
          ))}
        </div>
        <p className="text-[13px] text-muted">Auto learns it from your recent nights.</p>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="profile-steps" className={label}>
          Daily steps goal
        </label>
        <input
          id="profile-steps"
          className={`${input} tabular`}
          inputMode="numeric"
          aria-label="Daily steps goal"
          aria-invalid={stepsError}
          placeholder={ACTIVITY.defaultStepsGoal.toLocaleString('en-GB')}
          value={stepsText}
          onChange={(e) => setStepsDraft(e.target.value)}
          onBlur={commitSteps}
        />
        {stepsError ? (
          <p className="text-sm text-danger" role="alert">
            Enter a goal from 1,000 to 100,000 steps.
          </p>
        ) : (
          <p className="text-[13px] text-muted">For the Activity card on Today. Leave empty for 10,000.</p>
        )}
      </div>
    </section>
  )
}

/** Bar and plates: what the plate line and barbell warm-ups use. */
export function GymSection() {
  const profile = useProfile()
  if (profile === undefined) return null
  const gym = gymOf(profile)

  const togglePlate = (p: number) => {
    const on = gym.platesKg.includes(p)
    if (on && gym.platesKg.length === 1) return
    const next = ALL_PLATES.filter((x) => (x === p ? !on : gym.platesKg.includes(x)))
    void saveProfile({ plates_kg: next })
  }

  return (
    <section className={`${card} flex flex-col gap-3.5`} aria-label="Gym">
      <h2 className="eyebrow">Gym</h2>
      <div className="flex flex-col gap-2" role="group" aria-label="Bar">
        <span className={label}>Bar</span>
        <div className="flex flex-wrap gap-2">
          {BARS.map((b) => (
            <Choice key={b} on={gym.barKg === b} className="tabular" onClick={() => void saveProfile({ bar_kg: b })}>
              {b} kg
            </Choice>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-2" role="group" aria-label="Plates you have">
        <span className={label}>Plates you have</span>
        <div className="flex flex-wrap gap-2">
          {ALL_PLATES.map((p) => {
            const on = gym.platesKg.includes(p)
            return (
              <Choice key={p} on={on} className="tabular" onClick={() => togglePlate(p)}>
                {p} kg
              </Choice>
            )
          })}
        </div>
      </div>
    </section>
  )
}
