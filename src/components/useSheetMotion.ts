import { useCallback, useEffect, useLayoutEffect, useRef, type PointerEvent } from 'react'

// A critically damped spring: fast, and never overshoots. Units are px and seconds.
const STIFFNESS = 500
const DAMPING = 2 * Math.sqrt(STIFFNESS)
/** Released this fast downwards (px/s), the sheet closes whatever the distance. */
const FLICK = 500
/** Or dragged past this share of its height. */
const DISTANCE = 0.3
/** Movement before a press on the handle becomes a drag, so taps on its buttons still work. */
const SLOP = 4

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

interface Drag {
  id: number
  startY: number
  originY: number
  moved: boolean
  samples: { t: number; y: number }[]
  /** Aborted when the drag ends, removing its window listeners. */
  listening: AbortController
}

/**
 * Moves a bottom sheet: rises on mount, follows a drag on its handle, and closes on distance
 * or a flick. Grabbing it mid-animation takes over from where it is, and a release carries
 * the finger's speed into the spring. Positions are written to the DOM, not to state.
 */
export function useSheetMotion(onClose: () => void) {
  const rootRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const scrimRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  const m = useRef({ y: 0, v: 0, frame: 0, closing: false, drag: null as Drag | null })

  useLayoutEffect(() => {
    closeRef.current = onClose
  })

  const height = () => panelRef.current?.offsetHeight ?? 0

  const paint = useCallback(() => {
    const { y } = m.current
    if (panelRef.current) panelRef.current.style.transform = `translate3d(0, ${y}px, 0)`
    const h = height()
    if (scrimRef.current && h > 0) scrimRef.current.style.opacity = String(Math.min(1, Math.max(0, 1 - y / h)))
  }, [])

  /** Springs to `target`, starting from the current position and speed. `done` ends it early. */
  const animateTo = useCallback(
    (target: number, done?: (y: number) => boolean, then?: () => void) => {
      const s = m.current
      cancelAnimationFrame(s.frame)
      if (reducedMotion()) {
        s.y = target
        s.v = 0
        paint()
        then?.()
        return
      }
      let last = performance.now()
      const step = (now: number) => {
        const dt = Math.min((now - last) / 1000, 1 / 30)
        last = now
        s.v += (-STIFFNESS * (s.y - target) - DAMPING * s.v) * dt
        s.y += s.v * dt
        const settled = Math.abs(s.y - target) < 0.5 && Math.abs(s.v) < 5
        if (settled) {
          s.y = target
          s.v = 0
        }
        paint()
        if (settled || done?.(s.y)) then?.()
        else s.frame = requestAnimationFrame(step)
      }
      s.frame = requestAnimationFrame(step)
    },
    [paint],
  )

  /** Slides the sheet away, then calls onClose. Taps pass through to the page meanwhile. */
  const dismiss = useCallback(
    (velocity = 0) => {
      const s = m.current
      if (s.closing) return
      s.closing = true
      s.v = Math.max(velocity, 0)
      if (rootRef.current) rootRef.current.style.pointerEvents = 'none'
      const h = height()
      animateTo(h * 1.1, (y) => y >= h, () => closeRef.current())
    },
    [animateTo],
  )

  // Rise from below the screen on open.
  useLayoutEffect(() => {
    const s = m.current
    s.y = height()
    s.v = 0
    paint()
    animateTo(0)
    return () => cancelAnimationFrame(s.frame)
  }, [animateTo, paint])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && dismiss()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dismiss])

  // The rest of a drag is followed on window, so the pointer can leave the handle without
  // capture (capturing on press would swallow the click of a button inside the handle).
  const onMove = useCallback(
    (e: globalThis.PointerEvent) => {
      const s = m.current
      const d = s.drag
      if (!d || d.id !== e.pointerId) return
      const dy = e.clientY - d.startY
      if (!d.moved) {
        if (Math.abs(dy) < SLOP) return
        d.moved = true
        cancelAnimationFrame(s.frame)
      }
      const raw = d.originY + dy
      // Upwards it resists, the way a sheet at full height does.
      s.y = raw < 0 ? -Math.sqrt(-raw) * 2 : raw
      d.samples.push({ t: e.timeStamp, y: e.clientY })
      while (d.samples.length > 2 && e.timeStamp - d.samples[0]!.t > 80) d.samples.shift()
      paint()
    },
    [paint],
  )

  const onEnd = useCallback(
    (e: globalThis.PointerEvent) => {
      const s = m.current
      const d = s.drag
      if (!d || d.id !== e.pointerId) return
      s.drag = null
      d.listening.abort()
      if (!d.moved) return
      if (e.type === 'pointercancel') return animateTo(0)
      const first = d.samples[0]!
      const dt = (e.timeStamp - first.t) / 1000
      const velocity = dt > 0 ? (e.clientY - first.y) / dt : 0
      if (velocity > FLICK || s.y > height() * DISTANCE) dismiss(velocity)
      else {
        s.v = velocity
        animateTo(0)
      }
    },
    [animateTo, dismiss],
  )

  // Stop following a drag still in progress when the sheet unmounts.
  useEffect(() => {
    const s = m.current
    return () => s.drag?.listening.abort()
  }, [])

  const handleProps = {
    style: { touchAction: 'none' } as const,
    onPointerDown(e: PointerEvent<HTMLElement>) {
      const s = m.current
      if (s.closing || s.drag || (e.pointerType === 'mouse' && e.button !== 0)) return
      const listening = new AbortController()
      s.drag = { id: e.pointerId, startY: e.clientY, originY: s.y, moved: false, samples: [{ t: e.timeStamp, y: e.clientY }], listening }
      const { signal } = listening
      window.addEventListener('pointermove', onMove, { signal })
      window.addEventListener('pointerup', onEnd, { signal })
      window.addEventListener('pointercancel', onEnd, { signal })
    },
  }

  return { rootRef, panelRef, scrimRef, handleProps, dismiss }
}
