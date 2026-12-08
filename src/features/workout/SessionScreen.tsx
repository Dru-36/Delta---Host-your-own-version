import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { NumericKeypad } from '../../components/NumericKeypad'
import { PageHeader } from '../../components/PageHeader'
import { ActionList, Sheet } from '../../components/Sheet'
import { CheckIcon, EqualIcon, MoreIcon, TrophyIcon, UpIcon } from '../../components/icons'
import { showToast } from '../../components/toast'
import { btn, input } from '../../components/ui'
import { useNow } from '../../components/useNow'
import { db } from '../../db/db'
import { useActiveSession } from '../../db/queries'
import type { PlannedSet, ProgressionRule, SessionSet, SetType, TrackingType } from '../../db/types'
import { EFFORT, KEYPAD } from '../../domain/config'
import { gymOf, type Gym } from '../../domain/workout/gym'
import { useProfile } from '../body/queries'
import { formatElapsed, toLocalDate } from '../../domain/dates'
import { averageRir, effortLabel, rpeOf } from '../../domain/workout/effort'
import { compareSet, isHeadlinePr, type Outcome, type TargetValues } from '../../domain/workout/overload'
import { platesPerSide } from '../../domain/workout/plates'
import { nextSession, ruleFor } from '../../domain/workout/progression'
import { matchPrevious } from '../../domain/workout/previousValues'
import type { PrKind } from '../../domain/workout/prs'
import type { SetValues } from '../../domain/workout/sets'
import { setVolume } from '../../domain/workout/volume'
import { warmupSets } from '../../domain/workout/warmups'
import { keepAwake } from '../../platform'
import { ExercisePicker } from './ExercisePicker'
import { RecordCard } from './RecordCard'
import { clearLogDate, peekLogDate, rememberLogDate } from './logDate'
import { formatSet, formatVolume, SET_TYPE_LABEL, setBadge } from './format'
import {
  activeSession,
  addExercisesToSession,
  addSet,
  addWarmupSets,
  deleteSession,
  deleteSet,
  finishSession,
  moveSessionExercise,
  removeFromSuperset,
  removeSessionExercise,
  restoreSession,
  restoreSessionExercise,
  restoreSet,
  saveEditedSession,
  setSessionExerciseNote,
  setSessionNote,
  setSessionTimes,
  setWorkingWeight,
  startSession,
  supersetWithNext,
  swapSessionExercise,
  toggleSet,
  updateSet,
} from './ops'
import { useSession, type SessionDetail, type SessionItem } from './queries'

type ValueKey = 'weight_kg' | 'reps' | 'duration_seconds' | 'distance_km'

interface Field {
  key: ValueKey
  label: string
  step: number
  decimals: boolean
  allowNegative?: boolean
  /** Stored value → shown value (durations are stored in seconds, typed in minutes). */
  toDisplay?: (v: number) => number
  fromDisplay?: (v: number) => number
}

const FIELDS: Record<TrackingType, [Field, Field]> = {
  weight_reps: [
    { key: 'weight_kg', label: 'kg', step: KEYPAD.weightStepKg, decimals: true },
    { key: 'reps', label: 'reps', step: KEYPAD.repStep, decimals: false },
  ],
  bodyweight: [
    { key: 'weight_kg', label: '+kg', step: KEYPAD.weightStepKg, decimals: true, allowNegative: true },
    { key: 'reps', label: 'reps', step: KEYPAD.repStep, decimals: false },
  ],
  cardio: [
    {
      key: 'duration_seconds',
      label: 'min',
      step: 1,
      decimals: true,
      toDisplay: (s) => Math.round((s / 60) * 100) / 100,
      fromDisplay: (m) => Math.round(m * 60),
    },
    { key: 'distance_km', label: 'km', step: 0.5, decimals: true },
  ],
}

type Fill = Partial<Pick<SetValues, ValueKey>>

/** Values to show greyed and to fill on tick: the number to beat, then last time, then the routine's target. */
function fillFor(target: TargetValues | null, prev: SessionSet | null, plan: PlannedSet | undefined): Fill | null {
  if (target) return target
  if (prev) return prev
  if (plan && (plan.target_kg !== null || plan.target_reps_max !== null || plan.target_reps_min !== null))
    return { weight_kg: plan.target_kg, reps: plan.target_reps_max ?? plan.target_reps_min }
  return null
}

function showValue(field: Field, v: number | null | undefined) {
  if (v === null || v === undefined) return null
  const d = field.toDisplay ? field.toDisplay(v) : v
  if (field.key === 'weight_kg' && field.allowNegative && d > 0) return `+${d}`
  return String(d)
}

/** "2026-10-04T18:30" in local time, for a datetime-local input. */
function toLocalInput(iso: string) {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

interface KeypadState {
  set: SessionSet
  fieldIndex: 0 | 1
  tracking: TrackingType
  fill: Fill | null
  equipment: string | null
}

/** What last time and the overload targets say each set should be. */
function setGuides(item: SessionItem, plan: PlannedSet[] | undefined, rule: ProgressionRule | null | undefined) {
  const tracking = item.exercise?.tracking_type ?? 'weight_reps'
  const previous = matchPrevious(item.last?.sets ?? [], item.sets)
  const { targets, reason } = nextSession(ruleFor(rule, tracking), item.sets, previous, plan, tracking, KEYPAD.weightStepKg)
  return { tracking, previous, targets, reason }
}

/** The weight of the first working set: as entered, else the number to beat. */
function workingWeight(item: SessionItem, plan: PlannedSet[] | undefined, rule: ProgressionRule | null | undefined): number | null {
  const { previous, targets } = setGuides(item, plan, rule)
  const i = item.sets.findIndex((s) => s.set_type !== 'warmup')
  if (i < 0) return null
  return item.sets[i]!.weight_kg ?? fillFor(targets[i] ?? null, previous[i] ?? null, plan?.[i])?.weight_kg ?? null
}

/** The workout in progress. */
export function SessionScreen() {
  const active = useActiveSession()
  const detail = useSession(active?.id)
  const navigate = useNavigate()

  const hasActive = !!active
  useEffect(() => (hasActive ? keepAwake() : undefined), [hasActive])

  if (active === undefined || (active && detail === undefined)) return null
  if (!active || !detail) {
    return (
      <div className="flex flex-col gap-4 pt-10 text-center">
        <p className="text-muted">No workout in progress.</p>
        <button className={btn.primary} onClick={() => void startSession(null)}>
          Start without a routine
        </button>
        <Link to="/workout" className={btn.ghost + ' grid place-items-center'}>
          Choose a routine
        </Link>
      </div>
    )
  }

  return (
    <SessionEditor
      detail={detail}
      mode="live"
      onFinished={(differs) =>
        navigate(`/workout/history/${detail.session.id}/summary`, { replace: true, state: { differs: differs && !!detail.routine } })
      }
    />
  )
}

/** Editing a finished workout from history. */
export function EditSessionScreen() {
  const { id } = useParams()
  const detail = useSession(id)
  const navigate = useNavigate()
  if (detail === undefined) return null
  if (detail === null || !detail.session.finished_at) return <p className="pt-10 text-center text-muted">Workout not found.</p>
  return <SessionEditor detail={detail} mode="edit" onFinished={() => navigate(`/workout/history/${detail.session.id}`, { replace: true })} />
}

function SessionEditor({
  detail,
  mode,
  onFinished,
}: {
  detail: SessionDetail
  mode: 'live' | 'edit'
  onFinished: (differsFromRoutine: boolean) => void
}) {
  const navigate = useNavigate()
  const now = useNow()

  const gym = gymOf(useProfile())
  const [keypad, setKeypad] = useState<KeypadState | null>(null)
  const [setMenu, setSetMenu] = useState<SessionSet | null>(null)
  const [effortFor, setEffortFor] = useState<SessionSet | null>(null)
  const [exerciseMenu, setExerciseMenu] = useState<SessionItem | null>(null)
  const [noteFor, setNoteFor] = useState<{ id: string; kind: 'exercise' | 'session'; text: string } | null>(null)
  const [picker, setPicker] = useState<{ mode: 'add' } | { mode: 'swap'; seId: string } | null>(null)
  const [confirm, setConfirm] = useState<'finish' | null>(null)

  const { session, routine, items, plan, rules, prs } = detail
  const live = mode === 'live'
  const unticked = items.reduce((n, it) => n + it.sets.filter((s) => !s.completed_at).length, 0)
  const ticked = items.reduce((n, it) => n + it.sets.filter((s) => s.completed_at).length, 0)
  // Sets ticked while editing a past workout are dated inside it, so PRs stay in order.
  const tickTime = live ? undefined : session.finished_at!

  const onFinish = async () => {
    setConfirm(null)
    if (live) {
      const loggedOn = peekLogDate(session.id)
      const result = await finishSession(session.id)
      if (loggedOn && loggedOn < toLocalDate()) {
        const [y, m, d] = loggedOn.split('-').map(Number)
        if (y && m && d) {
          const duration = Math.max(1, Math.round((Date.now() - Date.parse(session.started_at)) / 60_000))
          const at = new Date(session.started_at)
          at.setFullYear(y, m - 1, d)
          await setSessionTimes(session.id, at.toISOString(), duration)
        }
      }
      clearLogDate(session.id)
      onFinished(result.differs)
    } else {
      await saveEditedSession(session.id)
      onFinished(false)
    }
  }

  // No confirm: the workout is soft-deleted and the toast can bring it back.
  const onDiscard = async () => {
    const loggedOn = peekLogDate(session.id)
    clearLogDate(session.id)
    await deleteSession(session.id)
    navigate('/workout', { replace: true })
    showToast(
      'Workout discarded',
      async () => {
        if (await activeSession()) throw new Error('Another workout is in progress')
        await restoreSession(session.id)
        if (loggedOn) rememberLogDate(session.id, loggedOn)
      },
      '/workout/session',
    )
  }

  const openKeypad = (set: SessionSet, fieldIndex: 0 | 1, tracking: TrackingType, fill: Fill | null, equipment: string | null) =>
    setKeypad({ set, fieldIndex, tracking, fill, equipment })

  const saveField = async (k: KeypadState, value: number | null) => {
    const field = FIELDS[k.tracking][k.fieldIndex]
    const stored = value === null ? null : field.fromDisplay ? field.fromDisplay(value) : value
    await updateSet(k.set.id, { [field.key]: stored })
    return { ...k.set, [field.key]: stored }
  }

  const menuItem = exerciseMenu && items.find((it) => it.se.id === exerciseMenu.se.id)
  const menuIndex = menuItem ? items.indexOf(menuItem) : -1
  const menuWarmups =
    menuItem && menuItem.exercise?.tracking_type === 'weight_reps'
      ? (() => {
          const kg = workingWeight(menuItem, plan.get(menuItem.se.exercise_id), rules.get(menuItem.se.exercise_id))
          return kg === null ? null : { kg, sets: warmupSets(kg, menuItem.exercise?.equipment ?? null, KEYPAD.weightStepKg, gym.barKg) }
        })()
      : null

  const totalSets = items.reduce((n, it) => n + it.sets.length, 0)
  let doneSets = 0
  let doneVolume = 0
  for (const it of items) {
    const tracking = it.exercise?.tracking_type ?? 'weight_reps'
    for (const s of it.sets) {
      if (!s.completed_at) continue
      doneSets++
      doneVolume += setVolume(s, tracking)
    }
  }

  // One italic line per screen: the first progression hint still in play.
  const hintId = items.find((it) => {
    const { reason } = setGuides(it, plan.get(it.se.exercise_id), rules.get(it.se.exercise_id))
    return reason && it.sets.some((x) => x.set_type !== 'warmup' && !x.completed_at)
  })?.se.id
  // The record moment: the latest headline best ticked so far.
  let record: { name: string; text: string } | null = null
  for (const it of items) {
    const tracking = it.exercise?.tracking_type ?? 'weight_reps'
    for (const st of it.sets) {
      if (st.completed_at && headlinePr(prs.get(st.id))) record = { name: it.exercise?.name ?? 'Exercise', text: formatSet(st, tracking) }
    }
  }

  return (
    <div className="flex flex-col gap-[18px]">
      {live ? (
        <>
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="display truncate">{routine?.name ?? 'Workout'}</h1>
            <p className="tabular mt-1.5 text-[13px] text-muted">
              <b className="figure text-[22px] font-extrabold text-fg">{formatElapsed(now - Date.parse(session.started_at))}</b>
              {doneSets > 0 && ` · ${doneSets} of ${totalSets} sets`}
              {doneVolume > 0 && ` · ${formatVolume(doneVolume)}`}
            </p>
          </div>
          <button className="press h-11 shrink-0 self-start rounded-xl border-[1.5px] border-fg px-[18px] text-[14px] font-extrabold tracking-[0.08em] text-fg uppercase" onClick={() => setConfirm('finish')}>
            Finish
          </button>
        </header>
        <VolumeVsLast items={items} />
        </>
      ) : (
        <div className="flex flex-col gap-[18px]">
          <PageHeader title={`Edit ${routine?.name ?? 'workout'}`} back={false} />
          <SessionTimes sessionId={session.id} startedAt={session.started_at} finishedAt={session.finished_at!} />
        </div>
      )}

      {items.map((item, idx) => {
        const g = item.se.superset_group
        const inGroup = g !== null && (items[idx - 1]?.se.superset_group === g || items[idx + 1]?.se.superset_group === g)
        const firstOfGroup = inGroup && items[idx - 1]?.se.superset_group !== g
        return (
          <ExerciseCard
            key={item.se.id}
            item={item}
            plan={plan.get(item.se.exercise_id)}
            rule={rules.get(item.se.exercise_id)}
            prs={prs}
            superset={inGroup ? (firstOfGroup ? 'first' : 'rest') : null}
            italicHint={item.se.id === hintId}
            onMenu={() => setExerciseMenu(item)}
            onSetMenu={setSetMenu}
            onEffort={setEffortFor}
            showPrevious={live}
            onField={(set, fi, tracking, fill) => openKeypad(set, fi, tracking, fill, item.exercise?.equipment ?? null)}
            onTick={async (set, tracking, fill) => {
              const ok = await toggleSet(set.id, tracking, fill, tickTime)
              if (!ok) {
                const fresh = (await db.session_set.get(set.id)) ?? set
                const missing = FIELDS[tracking].findIndex((f) => fresh[f.key] === null)
                openKeypad(fresh, (missing < 0 ? 0 : missing) as 0 | 1, tracking, fill, item.exercise?.equipment ?? null)
              }
            }}
          />
        )
      })}

      {live && record && (
        <RecordCard label="New record" ariaLabel="New record">
          {record.name}, {record.text}
        </RecordCard>
      )}

      <button className="press h-[52px] rounded-xl border border-dashed border-line bg-surface-2 text-[15px] font-bold tracking-[0.04em] uppercase" onClick={() => setPicker({ mode: 'add' })}>
        + Add exercises
      </button>

      <button
        className={`rounded-2xl border border-line bg-surface px-4 py-3.5 text-left text-[15px] ${session.note ? '' : 'text-muted'}`}
        onClick={() => setNoteFor({ id: session.id, kind: 'session', text: session.note ?? '' })}
      >
        {session.note ?? 'Add a workout note'}
      </button>

      {live ? (
        <>
          <button className={`${btn.primary} h-14`} onClick={() => setConfirm('finish')}>
            Finish workout
          </button>
          <button className={btn.danger} onClick={() => void onDiscard()}>
            Discard workout
          </button>
        </>
      ) : (
        // Edits save as they're made; Done only tidies away unticked sets.
        <button className={`${btn.primary} h-14`} onClick={() => (unticked ? setConfirm('finish') : void onFinish())}>
          Done
        </button>
      )}

      {/* Keypad */}
      {keypad && (() => {
        const field = FIELDS[keypad.tracking][keypad.fieldIndex]
        const current = keypad.set[field.key]
        const hintRaw = keypad.fill?.[field.key] ?? null
        const toD = (v: number | null) => (v === null ? null : field.toDisplay ? field.toDisplay(v) : v)
        return (
          <NumericKeypad
            key={`${keypad.set.id}-${keypad.fieldIndex}`}
            label={field.label}
            value={toD(current)}
            hint={toD(hintRaw)}
            step={field.step}
            decimals={field.decimals}
            allowNegative={field.allowNegative}
            footer={field.key === 'weight_kg' && keypad.equipment === 'barbell' ? (kg) => <PlateLine kg={kg} gym={gym} /> : undefined}
            onCancel={() => setKeypad(null)}
            onDone={async (v) => {
              await saveField(keypad, v)
              setKeypad(null)
            }}
            onNext={
              keypad.fieldIndex === 0
                ? async (v) => {
                    const updated = await saveField(keypad, v)
                    setKeypad({ ...keypad, set: updated, fieldIndex: 1 })
                  }
                : undefined
            }
          />
        )
      })()}

      {/* Set menu: effort, type and delete */}
      <Sheet open={!!setMenu} onClose={() => setSetMenu(null)} title={setMenu ? `Set ${setMenu.set_number}` : ''}>
        {setMenu && (
          <ActionList
            actions={[
              ...(rateable(setMenu, items.find((it) => it.sets.some((s) => s.id === setMenu.id))?.exercise?.tracking_type)
                ? [
                    {
                      label: setMenu.rir != null ? `Effort: ${effortLabel(setMenu.rir)}` : 'Effort (RIR)',
                      onClick: () => {
                        setEffortFor(setMenu)
                        setSetMenu(null)
                      },
                    },
                  ]
                : []),
              ...(['normal', 'warmup', 'drop', 'failure'] as SetType[]).map((t) => ({
                label: `${t === setMenu.set_type ? '✓ ' : ''}${SET_TYPE_LABEL[t]}`,
                onClick: async () => {
                  await updateSet(setMenu.id, { set_type: t })
                  setSetMenu(null)
                },
              })),
              {
                label: 'Delete set',
                danger: true,
                onClick: async () => {
                  const { id, set_number } = setMenu
                  await deleteSet(id)
                  setSetMenu(null)
                  showToast(`Set ${set_number} deleted`, () => restoreSet(id))
                },
              },
            ]}
          />
        )}
      </Sheet>

      {/* Effort: reps in reserve for a ticked set */}
      <Sheet open={!!effortFor} onClose={() => setEffortFor(null)} title={effortFor ? `Set ${effortFor.set_number}: reps left in the tank?` : ''}>
        {effortFor && (
          <ActionList
            actions={[
              ...EFFORT.options.map((r) => ({
                label: `${r === effortFor.rir ? '✓ ' : ''}${effortLabel(r)} · RPE ${rpeOf(r)}`,
                onClick: async () => {
                  await updateSet(effortFor.id, { rir: r })
                  setEffortFor(null)
                },
              })),
              ...(effortFor.rir != null
                ? [
                    {
                      label: 'Clear effort',
                      onClick: async () => {
                        await updateSet(effortFor.id, { rir: null })
                        setEffortFor(null)
                      },
                    },
                  ]
                : []),
            ]}
          />
        )}
      </Sheet>

      {/* Exercise menu */}
      <Sheet open={!!menuItem} onClose={() => setExerciseMenu(null)} title={menuItem?.exercise?.name}>
        {menuItem && (
          <ActionList
            actions={[
              {
                label: menuItem.se.note ? 'Edit note' : 'Add note',
                onClick: () => {
                  setNoteFor({ id: menuItem.se.id, kind: 'exercise', text: menuItem.se.note ?? '' })
                  setExerciseMenu(null)
                },
              },
              ...(menuWarmups && menuWarmups.sets.length > 0
                ? [
                    {
                      label: `Add warm-up sets to ${menuWarmups.kg} kg`,
                      onClick: async () => {
                        await addWarmupSets(menuItem.se.id, menuWarmups.sets)
                        setExerciseMenu(null)
                      },
                    },
                  ]
                : []),
              {
                label: 'Swap exercise',
                onClick: () => {
                  setPicker({ mode: 'swap', seId: menuItem.se.id })
                  setExerciseMenu(null)
                },
              },
              ...(menuIndex < items.length - 1 &&
              (menuItem.se.superset_group === null || items[menuIndex + 1]!.se.superset_group !== menuItem.se.superset_group)
                ? [
                    {
                      label: 'Superset with next exercise',
                      onClick: async () => {
                        await supersetWithNext('session_exercise', menuItem.se.id)
                        setExerciseMenu(null)
                      },
                    },
                  ]
                : []),
              ...(menuItem.se.superset_group !== null
                ? [
                    {
                      label: 'Remove from superset',
                      onClick: async () => {
                        await removeFromSuperset('session_exercise', menuItem.se.id)
                        setExerciseMenu(null)
                      },
                    },
                  ]
                : []),
              {
                label: 'Move up',
                disabled: menuIndex === 0,
                onClick: async () => {
                  await moveSessionExercise(session.id, menuItem.se.id, -1)
                  setExerciseMenu(null)
                },
              },
              {
                label: 'Move down',
                disabled: menuIndex === items.length - 1,
                onClick: async () => {
                  await moveSessionExercise(session.id, menuItem.se.id, 1)
                  setExerciseMenu(null)
                },
              },
              {
                label: 'Remove exercise',
                danger: true,
                onClick: async () => {
                  const seId = menuItem.se.id
                  await removeSessionExercise(seId)
                  setExerciseMenu(null)
                  showToast(`Removed ${menuItem.exercise?.name ?? 'exercise'}`, () => restoreSessionExercise(seId))
                },
              },
            ]}
          />
        )}
      </Sheet>

      {/* Notes */}
      <Sheet open={!!noteFor} onClose={() => setNoteFor(null)} title={noteFor?.kind === 'session' ? 'Workout note' : 'Exercise note'}>
        {noteFor && (
          <div className="flex flex-col gap-3 px-5 pb-5">
            <textarea
              autoFocus
              rows={4}
              className={`${input} py-2`}
              value={noteFor.text}
              onChange={(e) => setNoteFor({ ...noteFor, text: e.target.value })}
            />
            <button
              className={btn.primary}
              onClick={async () => {
                if (noteFor.kind === 'session') await setSessionNote(noteFor.id, noteFor.text)
                else await setSessionExerciseNote(noteFor.id, noteFor.text)
                setNoteFor(null)
              }}
            >
              Save note
            </button>
          </div>
        )}
      </Sheet>

      <ExercisePicker
        open={!!picker}
        mode={picker?.mode === 'swap' ? 'single' : 'multi'}
        title={picker?.mode === 'swap' ? 'Swap exercise' : 'Add exercises'}
        onClose={() => setPicker(null)}
        onPick={async (ids) => {
          if (picker?.mode === 'swap') await swapSessionExercise(picker.seId, ids[0]!)
          else await addExercisesToSession(session.id, ids)
        }}
      />

      {/* Finish / save / discard confirmations */}
      <Sheet open={confirm === 'finish'} onClose={() => setConfirm(null)} title={live ? 'Finish workout?' : 'Save changes?'}>
        <p className="px-5 pb-3 text-muted">
          {ticked === 0
            ? live
              ? 'No sets are ticked yet, so nothing would be saved. Discard the workout instead?'
              : 'No sets are ticked. Tick at least one set, or delete the workout from its summary.'
            : unticked > 0
              ? `${unticked} unticked set${unticked > 1 ? 's' : ''} will be dropped.`
              : 'All sets are ticked.'}
        </p>
        <div className="flex flex-col gap-2 px-5 pb-5">
          {ticked > 0 && (
            <button className={btn.primary} onClick={() => void onFinish()}>
              {live ? 'Finish' : 'Save'}
            </button>
          )}
          <button className={btn.secondary} onClick={() => setConfirm(null)}>
            Keep going
          </button>
        </div>
      </Sheet>
    </div>
  )
}

/**
 * Start date, start time and duration of a past workout: three fields in one row, so nothing is
 * clipped at 360 px (a single datetime-local cut off the time).
 */
function SessionTimes({ sessionId, startedAt, finishedAt }: { sessionId: string; startedAt: string; finishedAt: string }) {
  const local = toLocalInput(startedAt)
  const [day, setDay] = useState(local.slice(0, 10))
  const [time, setTime] = useState(local.slice(11, 16))
  const [minutes, setMinutes] = useState(String(Math.max(1, Math.round((Date.parse(finishedAt) - Date.parse(startedAt)) / 60000))))
  const save = (d = day, t = time) => {
    const at = new Date(`${d}T${t}`)
    const mins = Number(minutes)
    if (!Number.isNaN(at.getTime()) && mins > 0) void setSessionTimes(sessionId, at.toISOString(), mins)
  }
  const field = `${input} min-w-0 w-full`
  return (
    <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.8fr)] gap-2">
      <label className="flex min-w-0 flex-col gap-1">
        <span className="eyebrow">Date</span>
        <input type="date" className={field} value={day} onChange={(e) => setDay(e.target.value)} onBlur={() => save()} />
      </label>
      <label className="flex min-w-0 flex-col gap-1">
        <span className="eyebrow">Start</span>
        <input type="time" className={field} value={time} onChange={(e) => setTime(e.target.value)} onBlur={() => save()} />
      </label>
      <label className="flex min-w-0 flex-col gap-1">
        <span className="eyebrow">Min</span>
        <input className={`${field} tabular`} inputMode="numeric" aria-label="Minutes" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ''))} onBlur={() => save()} />
      </label>
    </div>
  )
}

interface CardProps {
  item: SessionItem
  plan: PlannedSet[] | undefined
  rule: ProgressionRule | null | undefined
  prs: Map<string, PrKind[]>
  superset: 'first' | 'rest' | null
  /** The progression hint is the one italic line on the screen. */
  italicHint: boolean
  onMenu: () => void
  onSetMenu: (s: SessionSet) => void
  onEffort: (s: SessionSet) => void
  /** Last time's set beside each row; off when editing a past workout, where it means nothing. */
  showPrevious: boolean
  onField: (s: SessionSet, fieldIndex: 0 | 1, tracking: TrackingType, fill: Fill | null) => void
  onTick: (s: SessionSet, tracking: TrackingType, fill: Fill | null) => void
}

/** Effort applies to a ticked working set of a lift, not to warm-ups or cardio. */
function rateable(set: SessionSet, tracking: TrackingType | undefined): boolean {
  return !!set.completed_at && set.set_type !== 'warmup' && tracking !== 'cardio'
}

function ExerciseCard({ item, plan, rule, prs, superset, italicHint, showPrevious, onMenu, onSetMenu, onEffort, onField, onTick }: CardProps) {
  const { tracking, previous, targets, reason } = setGuides(item, plan, rule)
  const fields = FIELDS[tracking]
  // Offer the deload until a working set is at or below it.
  const showStall =
    !!item.stall &&
    item.sets.some((s) => s.set_type !== 'warmup' && !s.completed_at) &&
    !item.sets.some((s) => s.set_type !== 'warmup' && s.weight_kg !== null && s.weight_kg <= item.stall!.deloadKg)
  const lastLine = lastTimeLine(item.last?.sets ?? [], tracking)
  let working = 0

  return (
    <section
      data-testid="exercise-card"
      data-superset={superset ?? undefined}
      className={`rounded-2xl border border-line bg-surface px-2.5 pt-3.5 pb-2 ${superset ? 'border-l-4 border-l-accent' : ''} ${superset === 'rest' ? '-mt-2 rounded-t-none' : ''}`}
    >
      {superset === 'first' && <p className="eyebrow mb-1 px-1.5 text-accent">Superset</p>}
      <div className="mb-2 flex items-start justify-between gap-2 px-1.5">
        <div className="min-w-0">
          <Link to={`/workout/exercises/${item.se.exercise_id}`} className="text-[18px] font-bold text-fg">
            {item.exercise?.name ?? 'Unknown exercise'}
          </Link>
          {lastLine && (
            <p className="tabular font-data text-[13px] text-muted" data-testid="last-time">
              Last {lastLine}
            </p>
          )}
          {reason && item.sets.some((s) => s.set_type !== 'warmup' && !s.completed_at) && (
            <p className={italicHint ? 'serif mt-1.5 border-l-4 border-l-accent pl-2.5 text-[14px] leading-snug text-fg italic' : 'mt-1 text-[13px] text-muted'} data-testid="progression">
              {reason}
            </p>
          )}
          {item.last?.note && <p className="text-[15px] text-muted">“{item.last.note}”</p>}
          {showStall && (
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px] text-muted" data-testid="stall">
              <span>No new best in {item.stall!.sessions} sessions.</span>
              <button className="hit-y min-h-9 font-semibold text-fg underline" onClick={() => void setWorkingWeight(item.se.id, item.stall!.deloadKg)}>
                Deload to {item.stall!.deloadKg} kg
              </button>
            </p>
          )}
          {item.se.note && <p className="text-[15px]">{item.se.note}</p>}
        </div>
        <button className={btn.icon} aria-label={`Options for ${item.exercise?.name}`} onClick={onMenu}>
          <MoreIcon />
        </button>
      </div>

      <div className="eyebrow grid grid-cols-[28px_minmax(0,1fr)_62px_50px_44px] items-center gap-x-2 px-1.5 pb-1.5 text-[10px]">
        <span>Set</span>
        <span>{showPrevious ? 'Previous' : ''}</span>
        <span className="text-center">{fields[0].label}</span>
        <span className="text-center">{fields[1].label}</span>
        <span />
      </div>

      {item.sets.map((set, i) => {
        if (set.set_type !== 'warmup') working++
        const prev = previous[i] ?? null
        const target = targets[i] ?? null
        const fill = fillFor(target, prev, plan?.[i])
        const done = !!set.completed_at
        const best = done ? headlinePr(prs.get(set.id)) : null
        const outcome = done && !best ? compareSet(set, prev, tracking) : null
        // A ticked row takes a faint wash of its result: lime for a record, the beat colour for a beat, none otherwise.
        const wash = !done ? '' : best ? 'bg-[color-mix(in_srgb,var(--pr-fill)_18%,transparent)]' : outcome === 'beat' ? 'bg-[color-mix(in_srgb,var(--beat)_10%,transparent)]' : ''
        const chip = best ? (
          <Link to={`/workout/exercises/${item.se.exercise_id}?tab=records`} className="inline-flex items-center gap-1 font-bold text-pr" data-testid="pr-badge"><TrophyIcon /> {PB_SHORT[best]}</Link>
        ) : outcome && outcome !== 'below' ? (
          <OutcomeChip outcome={outcome} done={set} prev={prev!} tracking={tracking} />
        ) : null
        // Effort is rated from the set menu; once rated it reads beside the result and opens the sheet again.
        const effort = set.rir != null && rateable(set, tracking) && (
          <button data-testid="effort" aria-label={`Set ${set.set_number} effort`} className="font-data hit-y min-h-9 font-semibold text-fg" onClick={() => onEffort(set)}>
            {effortLabel(set.rir)}
          </button>
        )
        return (
          <div key={set.id} data-testid="set-row" className={`grid min-h-[54px] grid-cols-[28px_minmax(0,1fr)_62px_50px_44px] items-center gap-x-2 rounded-xl px-1.5 ${wash}`}>
            <button className="min-h-12 text-left" aria-label={`Set ${set.set_number} options`} onClick={() => onSetMenu(set)}>
              <span className={`serif text-[24px] ${set.set_type === 'normal' ? 'text-fg' : 'text-muted'}`}>{setBadge(set.set_type, working)}</span>
            </button>
            <span className="min-w-0">
              {showPrevious && <span className="tabular font-data block truncate text-[13px] leading-tight text-muted">{prev ? formatSet(prev, tracking) : '–'}</span>}
              {/* Result and effort on their own lines: no separator dot to strand when they wrap. */}
              {(chip || effort) && (
                <span className="flex min-w-0 flex-col items-start text-[13px] leading-tight">
                  {chip}
                  {effort}
                </span>
              )}
            </span>
            {fields.map((f, fi) => {
              const typed = showValue(f, set[f.key])
              const suggested = showValue(f, fill?.[f.key])
              return (
                <button
                  key={f.key}
                  aria-label={`Set ${set.set_number} ${f.label}`}
                  className={`tabular font-data hit-y h-10 rounded-xl border border-line text-[17px] font-bold ${done ? 'bg-bg' : 'bg-surface-2'} ${typed || !suggested ? 'text-fg' : 'text-muted'}`}
                  onClick={() => onField(set, fi as 0 | 1, tracking, fill)}
                >
                  {typed ?? (suggested ?? <span className="text-ghost">–</span>)}
                </button>
              )
            })}
            <button
              aria-label={`${done ? 'Untick' : 'Tick'} set ${set.set_number}`}
              aria-pressed={done}
              className={`press grid size-11 place-items-center rounded-xl ${!done ? 'bg-surface-2 text-muted' : best ? 'bg-pr-fill text-pr-fg' : outcome === 'beat' ? 'bg-beat text-beat-fg' : 'bg-match text-beat-fg'}`}
              onClick={() => onTick(set, tracking, fill)}
            >
              <CheckIcon />
            </button>
          </div>
        )
      })}

      <button className="press hit-y mt-0.5 min-h-11 w-full text-[14px] font-bold tracking-[0.04em] text-accent uppercase" onClick={() => void addSet(item.se.id)}>
        + Add set
      </button>
    </section>
  )
}

/** The plates for each side of the bar, under the weight keypad. */
function PlateLine({ kg, gym }: { kg: number | null; gym: Gym }) {
  const load = kg === null ? null : platesPerSide(kg, gym.barKg, gym.platesKg)
  if (!load) return <p className="font-data text-[13px] text-muted">Bar is {gym.barKg} kg</p>
  return (
    <div className="flex flex-wrap items-center gap-2.5" data-testid="plates">
      <span className="text-[13px] text-muted">{load.perSide.length ? 'Each side' : 'Empty bar'}</span>
      {load.perSide.length > 0 && (
        <span aria-hidden className="flex items-center gap-[3px]">
          {load.perSide.map((p, i) => (
            <span
              key={i}
              className="rounded-[3px] bg-fg"
              style={{ width: Math.max(6, Math.min(14, 4 + p / 3)), height: Math.max(20, Math.min(46, 14 + p * 1.3)), opacity: 0.55 + Math.min(0.45, p / 60) }}
            />
          ))}
        </span>
      )}
      {load.perSide.map((p, i) => (
        <span key={i} className="tabular font-data text-[15px] font-semibold">
          {p}
        </span>
      ))}
      {load.leftover > 0 && <span className="font-data text-[13px] text-warn">{load.leftover} kg won’t load</span>}
    </div>
  )
}

/** "+1 rep", "+2.5 kg" or "last time" with an icon, in place of the target once a set is ticked. */
export function OutcomeChip({ outcome, done, prev, tracking }: { outcome: Outcome; done: Pick<SetValues, 'weight_kg' | 'reps'>; prev: Pick<SetValues, 'weight_kg' | 'reps'>; tracking: TrackingType }) {
  if (outcome === 'matched')
    return (
      <span className="inline-flex items-center gap-1 font-semibold text-match" data-testid="outcome">
        <EqualIcon /> last time
      </span>
    )
  const dw = (done.weight_kg ?? 0) - (prev.weight_kg ?? 0)
  const dr = (done.reps ?? 0) - (prev.reps ?? 0)
  const label = tracking === 'cardio' ? 'beat last' : dw > 0 ? `+${Math.round(dw * 100) / 100} kg` : `+${dr} rep${dr === 1 ? '' : 's'}`
  return (
    <span className="inline-flex items-center gap-1 font-semibold text-beat" data-testid="outcome">
      <UpIcon /> {label}
    </span>
  )
}

/** Short names for a record, to fit beside the set. */
const PB_SHORT: Record<PrKind, string> = {
  weight: 'Heaviest',
  e1rm: 'Best 1RM',
  volume: 'Best volume',
  reps_at_weight: 'Most reps',
  reps: 'Most reps',
  added_weight: 'Heaviest',
  distance: 'Furthest',
  duration: 'Longest',
}

/** The record to name for a set, or null when it's not a headline best. */
function headlinePr(kinds: PrKind[] | undefined): PrKind | null {
  return isHeadlinePr(kinds) ? kinds.find((k) => k !== 'reps_at_weight')! : null
}

/** "80 × 8 · 8 · 7": last time's working sets, with the weight shown once when it didn't change. */
function lastTimeLine(sets: SessionSet[], tracking: TrackingType): string | null {
  const working = sets.filter((s) => s.set_type !== 'warmup')
  if (working.length === 0) return null
  const sameWeight = tracking !== 'cardio' && working.every((s) => s.weight_kg === working[0]!.weight_kg)
  const rir = averageRir(working)
  const effort = rir === null ? '' : ` · RIR ${rir}`
  if (sameWeight && working[0]!.reps !== null)
    return `${formatSet(working[0]!, tracking)}${working.slice(1).map((s) => ` · ${s.reps ?? '–'}`).join('')}${effort}`
  return working.map((s) => formatSet(s, tracking)).join(' · ') + effort
}

/** Ticked volume so far against the last time you did these exercises. */
function VolumeVsLast({ items }: { items: SessionItem[] }) {
  let now = 0
  let last = 0
  for (const it of items) {
    const tracking = it.exercise?.tracking_type ?? 'weight_reps'
    for (const s of it.sets) if (s.completed_at) now += setVolume(s, tracking)
    for (const s of it.last?.sets ?? []) last += setVolume(s, tracking)
  }
  if (last === 0) return null
  const pct = Math.round(((now - last) / last) * 100)
  const fill = Math.min(100, (now / last) * 100)
  return (
    <div aria-label="Volume against last time">
      <div className="eyebrow flex justify-between">
        <span>Volume vs last time</span>
        <span className={`tabular ${now >= last ? 'text-beat' : 'text-muted'}`}>{now >= last ? `+${pct}%` : `${Math.round(fill)}%`}</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded bg-surface-2">
        <div className={`h-full rounded ${now >= last ? 'bg-beat' : 'bg-accent'}`} style={{ width: `${fill}%` }} />
      </div>
    </div>
  )
}

