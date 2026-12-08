import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { BackspaceIcon } from '../components/icons'
import { useSheetMotion } from './useSheetMotion'

interface Props {
  label: string
  value: number | null
  /** Shown greyed when the field is empty, e.g. last time's value. */
  hint?: number | null
  step: number
  decimals: boolean
  allowNegative?: boolean
  onDone: (value: number | null) => void
  /** When set, shows "Next" and moves to the following field. */
  onNext?: (value: number | null) => void
  onCancel: () => void
  /** Extra help under the display, given the value shown (typed, or the hint). */
  footer?: (value: number | null) => ReactNode
}

const fmt = (n: number) => String(Math.round(n * 1000) / 1000)

/** A flat key: a surface with a hairline; it fills with the pressed tone while it is held. */
function Key({ className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const [down, setDown] = useState(false)
  return (
    <button
      {...rest}
      className={`${className} ${down ? 'bg-surface-2' : 'bg-surface'}`}
      onPointerDown={() => setDown(true)}
      onPointerUp={() => setDown(false)}
      onPointerLeave={() => setDown(false)}
      onPointerCancel={() => setDown(false)}
    />
  )
}

export function NumericKeypad({ label, value, hint, step, decimals, allowNegative, onDone, onNext, onCancel, footer }: Props) {
  const [text, setText] = useState(value === null ? '' : fmt(value))
  const [fresh, setFresh] = useState(true) // first key press replaces the existing value
  const { rootRef, panelRef, scrimRef, handleProps, dismiss } = useSheetMotion(onCancel)

  const parsed = text === '' || text === '-' || text === '.' ? null : Number(text)
  const base = parsed ?? hint ?? 0

  const press = (k: string) => {
    let t = fresh ? '' : text
    setFresh(false)
    if (k === '⌫') return setText((fresh ? text : t).slice(0, -1))
    if (k === '.') {
      if (!decimals || t.includes('.')) return
      t = t === '' ? '0' : t
    }
    if (t.replace('-', '').replace('.', '').length >= 6) return
    setText(t + k)
  }
  const stepBy = (dir: 1 | -1) => {
    let next = Math.round((base + dir * step) * 1000) / 1000
    if (!allowNegative && next < 0) next = 0
    setText(fmt(next))
    setFresh(true)
  }
  const flipSign = () => {
    setText(parsed === null ? '-' : fmt(-parsed))
    setFresh(false)
  }

  // Flat keys with a hairline; the figures are condensed, like the set cells.
  const key = 'grid min-h-[52px] place-items-center rounded-xl border border-line text-fg transition-transform duration-100 active:scale-[0.97] disabled:opacity-40'
  const fig = `${key} figure text-[26px]`
  return (
    <div ref={rootRef} className="fixed inset-0 z-[60] flex flex-col justify-end" role="dialog" aria-label={`Enter ${label}`}>
      <div ref={scrimRef} className="absolute inset-0 bg-[var(--scrim)]" onClick={() => dismiss()} />
      <div
        ref={panelRef}
        className="sheet-panel relative mx-auto w-full max-w-[480px] rounded-t-2xl border border-b-0 border-line bg-bg px-5 pt-2.5 pb-[max(env(safe-area-inset-bottom),20px)] shadow-[0_-14px_40px_rgba(0,0,0,0.25)] after:absolute after:inset-x-0 after:top-full after:h-24 after:bg-bg"
      >
        {/* The grabber and the display are the drag handle; the keys stay plain buttons. */}
        <div {...handleProps} className="-mx-5 -mt-2.5 cursor-grab px-5 pt-2.5 select-none active:cursor-grabbing">
          <div className="mx-auto mb-3.5 h-[5px] w-10 rounded-full bg-line" aria-hidden />
          {/* The field being entered: a surface with a cobalt ring. */}
          <div className="flex h-[84px] flex-col items-center justify-center rounded-xl border border-line bg-surface ring-[1.5px] ring-accent">
            <span className="eyebrow">{label}</span>
            <span
              className={`figure text-[44px] leading-[1] ${parsed === null ? 'text-ghost' : ''}`}
              data-testid="keypad-display"
            >
              {parsed === null ? (hint != null ? fmt(hint) : '–') : text}
            </span>
          </div>
        </div>
        {footer && <div className="mt-3.5">{footer(parsed ?? hint ?? null)}</div>}
        <div className="mt-3.5 grid grid-cols-4 gap-2.5">
          {['1', '2', '3'].map((k) => (
            <Key key={k} className={fig} onClick={() => press(k)}>{k}</Key>
          ))}
          <Key className={fig} aria-label={`minus ${step}`} onClick={() => stepBy(-1)}>−{step}</Key>
          {['4', '5', '6'].map((k) => (
            <Key key={k} className={fig} onClick={() => press(k)}>{k}</Key>
          ))}
          <Key className={fig} aria-label={`plus ${step}`} onClick={() => stepBy(1)}>+{step}</Key>
          {['7', '8', '9'].map((k) => (
            <Key key={k} className={fig} onClick={() => press(k)}>{k}</Key>
          ))}
          <Key className={`${fig} row-span-2`} aria-label="Delete" onClick={() => press('⌫')}><BackspaceIcon /></Key>
          {allowNegative ? (
            <Key className={`${fig} text-[28px]`} onClick={flipSign} aria-label="Toggle added or assisted">±</Key>
          ) : (
            <Key className={`${key} text-[15px] font-semibold text-muted`} onClick={() => { setText(''); setFresh(false) }}>Clear</Key>
          )}
          <Key className={fig} disabled={!decimals} onClick={() => press('.')}>{decimals ? '.' : ''}</Key>
          <Key className={fig} onClick={() => press('0')}>0</Key>
        </div>
        <button
          className="press mt-3.5 grid h-14 w-full place-items-center rounded-xl bg-accent text-[15px] font-extrabold tracking-[0.08em] text-accent-fg uppercase"
          onClick={() => (onNext ? onNext(parsed) : onDone(parsed))}
        >
          {onNext ? 'Next' : 'Done'}
        </button>
      </div>
    </div>
  )
}
