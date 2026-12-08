import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ChevronLeft, CloseIcon, MoreIcon } from '../../components/icons'
import { ActionList, Sheet } from '../../components/Sheet'
import { showToast } from '../../components/toast'
import { btn, input } from '../../components/ui'
import type { PlannedSet, RoutineExercise, SetType } from '../../db/types'
import { RULE_DESCRIPTION, RULE_NAME, RULES } from '../../domain/workout/progression'
import { ExercisePicker } from './ExercisePicker'
import { SET_TYPE_LABEL, setBadge } from './format'
import {
  addRoutineExercises,
  moveRoutineExercise,
  removeFromSuperset,
  supersetWithNext,
  removeRoutineExercise,
  restoreRoutineExercise,
  setProgressionRule,
  swapRoutineExercise,
  updatePlannedSets,
  updateRoutine,
} from './ops'
import { useRoutine } from './queries'
import { useStartWorkout } from './WorkoutScreen'

const numOrNull = (s: string) => (s.trim() === '' || Number.isNaN(Number(s)) ? null : Number(s))

export function RoutineEditor() {
  const { id } = useParams()
  const detail = useRoutine(id)
  const navigate = useNavigate()
  const start = useStartWorkout()
  const [picker, setPicker] = useState<{ mode: 'add' } | { mode: 'swap'; reId: string } | null>(null)
  const [menu, setMenu] = useState<RoutineExercise | null>(null)
  const [typeMenu, setTypeMenu] = useState<{ re: RoutineExercise; index: number } | null>(null)
  const [ruleFor, setRuleFor] = useState<RoutineExercise | null>(null)

  if (detail === undefined) return null
  if (detail === null) {
    return (
      <div className="pt-10 text-center text-muted">
        Routine not found. <Link to="/workout" className="font-semibold underline">Back to Workout</Link>
      </div>
    )
  }
  const { routine, items } = detail

  const setPlan = (re: RoutineExercise, fn: (sets: PlannedSet[]) => PlannedSet[]) =>
    void updatePlannedSets(re.id, fn(structuredClone(re.planned_sets)))

  return (
    <div className="flex flex-col gap-[18px]">
      <header className="flex items-center gap-1">
        <button className={btn.icon} aria-label="Back" onClick={() => navigate('/workout')}>
          <ChevronLeft />
        </button>
        <input
          key={routine.id}
          className="large-title min-h-12 min-w-0 flex-1 bg-transparent focus:outline-none"
          defaultValue={routine.name}
          aria-label="Routine name"
          onBlur={(e) => e.target.value.trim() && e.target.value !== routine.name && void updateRoutine(routine.id, { name: e.target.value.trim() })}
        />
      </header>

      {items.map(({ re, exercise }, idx) => {
        let working = 0
        const g = re.superset_group
        const inGroup = g !== null && (items[idx - 1]?.re.superset_group === g || items[idx + 1]?.re.superset_group === g)
        const first = inGroup && items[idx - 1]?.re.superset_group !== g
        return (
          <section
            key={re.id}
            data-testid="routine-exercise"
            data-superset={inGroup ? (first ? 'first' : 'rest') : undefined}
            className={`rounded-2xl border border-line bg-surface px-4 pt-4 pb-2.5 ${inGroup ? 'border-l-4 border-accent' : ''} ${inGroup && !first ? '-mt-2 rounded-t-none' : ''}`}
          >
            {first && <p className="eyebrow mb-1 text-accent">Superset</p>}
            <div className="mb-1 flex items-center justify-between gap-2">
              <h3 className="text-[17px] font-semibold">{exercise?.name ?? 'Unknown exercise'}</h3>
              <button className={btn.icon} aria-label={`Options for ${exercise?.name}`} onClick={() => setMenu(re)}>
                <MoreIcon />
              </button>
            </div>
            {exercise?.tracking_type === 'weight_reps' && (
              <button
                className="hit-y mb-1.5 flex min-h-9 items-center gap-1 text-[13px] text-muted"
                aria-label={`Progression for ${exercise.name}`}
                onClick={() => setRuleFor(re)}
              >
                <span>Progression:</span>
                <span className="font-semibold text-fg">{RULE_NAME[re.progression ?? 'double']}</span>
              </button>
            )}
            <div className="eyebrow grid grid-cols-[34px_1fr_1fr_1fr_40px] gap-2.5 text-[11px] tracking-[0.14em]">
              <span>Set</span>
              <span className="text-center">From</span>
              <span className="text-center">to</span>
              <span className="text-center">kg</span>
              <span />
            </div>
            {re.planned_sets.map((p, i) => {
              if (p.set_type !== 'warmup') working++
              const edit = (patch: Partial<PlannedSet>) => setPlan(re, (sets) => sets.map((s, j) => (j === i ? { ...s, ...patch } : s)))
              return (
                <div key={`${i}-${re.updated_at}`} className="mt-2 grid grid-cols-[34px_1fr_1fr_1fr_40px] items-center gap-2.5">
                  <button className={`serif min-h-11 text-left text-[20px] ${p.set_type === 'normal' ? '' : 'text-muted'}`} onClick={() => setTypeMenu({ re, index: i })}>
                    {setBadge(p.set_type, working)}
                  </button>
                  <input className={`${input} min-h-11 rounded-xl px-1 text-center font-semibold`} inputMode="numeric" placeholder="–" aria-label="Target reps from"
                    defaultValue={p.target_reps_min ?? ''} onBlur={(e) => edit({ target_reps_min: numOrNull(e.target.value) })} />
                  <input className={`${input} min-h-11 rounded-xl px-1 text-center font-semibold`} inputMode="numeric" placeholder="–" aria-label="Target reps to"
                    defaultValue={p.target_reps_max ?? ''} onBlur={(e) => edit({ target_reps_max: numOrNull(e.target.value) })} />
                  <input className={`${input} min-h-11 rounded-xl px-1 text-center font-semibold`} inputMode="decimal" placeholder="–" aria-label="Target kg"
                    defaultValue={p.target_kg ?? ''} onBlur={(e) => edit({ target_kg: numOrNull(e.target.value) })} />
                  <button className="grid min-h-11 place-items-center text-muted" aria-label="Remove set" onClick={() => setPlan(re, (sets) => sets.filter((_, j) => j !== i))}>
                    <CloseIcon />
                  </button>
                </div>
              )
            })}
            <button
              className="press hit-y mt-1 min-h-11 text-[15px] font-semibold text-fg"
              onClick={() =>
                setPlan(re, (sets) => [
                  ...sets,
                  sets.length
                    ? { ...sets[sets.length - 1]!, set_type: 'normal' as SetType }
                    : { set_type: 'normal', target_reps_min: null, target_reps_max: null, target_kg: null },
                ])
              }
            >
              + Add set
            </button>
          </section>
        )
      })}

      <button className="press h-[52px] rounded-xl border border-dashed border-line bg-surface-2 text-[15px] font-bold tracking-[0.04em] uppercase" onClick={() => setPicker({ mode: 'add' })}>
        + Add exercises
      </button>
      {items.length > 0 && (
        <button className={`${btn.primary} h-14`} onClick={() => void start(routine.id)} disabled={routine.archived}>
          Start this routine
        </button>
      )}

      <ExercisePicker
        open={!!picker}
        mode={picker?.mode === 'swap' ? 'single' : 'multi'}
        title={picker?.mode === 'swap' ? 'Swap exercise' : 'Add exercises'}
        onClose={() => setPicker(null)}
        onPick={async (ids) => {
          if (picker?.mode === 'swap') await swapRoutineExercise(picker.reId, ids[0]!)
          else await addRoutineExercises(routine.id, ids)
        }}
      />

      <Sheet open={!!menu} onClose={() => setMenu(null)} title="Exercise">
        {menu && (
          <ActionList
            actions={[
              { label: 'Swap exercise', onClick: () => { setPicker({ mode: 'swap', reId: menu.id }); setMenu(null) } },
              ...(() => {
                const i = items.findIndex((x) => x.re.id === menu.id)
                const next = items[i + 1]?.re
                const out = []
                if (next && (menu.superset_group === null || next.superset_group !== menu.superset_group))
                  out.push({ label: 'Superset with next exercise', onClick: async () => { await supersetWithNext('routine_exercise', menu.id); setMenu(null) } })
                if (menu.superset_group !== null)
                  out.push({ label: 'Remove from superset', onClick: async () => { await removeFromSuperset('routine_exercise', menu.id); setMenu(null) } })
                return out
              })(),
              { label: 'Move up', disabled: items[0]?.re.id === menu.id, onClick: async () => { await moveRoutineExercise(routine.id, menu.id, -1); setMenu(null) } },
              { label: 'Move down', disabled: items[items.length - 1]?.re.id === menu.id, onClick: async () => { await moveRoutineExercise(routine.id, menu.id, 1); setMenu(null) } },
              {
                label: 'Remove exercise',
                danger: true,
                onClick: async () => {
                  const { id } = menu
                  const name = items.find((x) => x.re.id === id)?.exercise?.name ?? 'exercise'
                  await removeRoutineExercise(id)
                  setMenu(null)
                  showToast(`Removed ${name}`, () => restoreRoutineExercise(id))
                },
              },
            ]}
          />
        )}
      </Sheet>

      <Sheet open={!!ruleFor} onClose={() => setRuleFor(null)} title="How should targets move?">
        {ruleFor && (
          <div className="flex flex-col px-2 pb-3">
            {RULES.map((r) => {
              const chosen = (ruleFor.progression ?? 'double') === r
              return (
                <button
                  key={r}
                  aria-pressed={chosen}
                  className={`press flex flex-col gap-0.5 rounded-xl px-3 py-2.5 text-left ${chosen ? 'bg-accent/10' : ''}`}
                  onClick={async () => {
                    await setProgressionRule(ruleFor.id, r)
                    setRuleFor(null)
                  }}
                >
                  <span className="text-[17px]">{chosen ? '✓ ' : ''}{RULE_NAME[r]}</span>
                  <span className="text-[15px] text-muted">{RULE_DESCRIPTION[r]}</span>
                </button>
              )
            })}
          </div>
        )}
      </Sheet>

      <Sheet open={!!typeMenu} onClose={() => setTypeMenu(null)} title="Set type">
        {typeMenu && (
          <ActionList
            actions={(['normal', 'warmup', 'drop', 'failure'] as SetType[]).map((t) => ({
              label: `${typeMenu.re.planned_sets[typeMenu.index]?.set_type === t ? '✓ ' : ''}${SET_TYPE_LABEL[t]}`,
              onClick: () => {
                setPlan(typeMenu.re, (sets) => sets.map((s, j) => (j === typeMenu.index ? { ...s, set_type: t } : s)))
                setTypeMenu(null)
              },
            }))}
          />
        )}
      </Sheet>
    </div>
  )
}
