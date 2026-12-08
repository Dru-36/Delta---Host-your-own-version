import { useEffect, useRef, useState, type RefObject } from 'react'

/** How far a drag must go before letting go refreshes. */
export const PULL_THRESHOLD = 70
const MAX_PULL = 120

/**
 * Pull down from the top of the page's scroll container (the nearest `main`) to refresh.
 * Returns how far the page has been pulled, in px (0 when idle). The listeners are passive, so
 * ordinary scrolling is untouched: a drag only counts when it starts with the page at the top.
 */
export function usePullToRefresh(root: RefObject<HTMLElement | null>, onRefresh: () => void): number {
  const [pull, setPull] = useState(0)
  const refresh = useRef(onRefresh)
  useEffect(() => {
    refresh.current = onRefresh
  })

  useEffect(() => {
    const scroller = root.current?.closest('main')
    if (!scroller) return
    let startY: number | null = null
    let dist = 0
    const reset = () => {
      startY = null
      dist = 0
      setPull(0)
    }
    const onStart = (e: TouchEvent) => {
      startY = e.touches.length === 1 && scroller.scrollTop <= 0 ? e.touches[0]!.clientY : null
      dist = 0
    }
    const onMove = (e: TouchEvent) => {
      if (startY === null) return
      if (scroller.scrollTop > 0) return reset()
      dist = Math.max(0, Math.min(MAX_PULL, e.touches[0]!.clientY - startY))
      setPull(dist)
    }
    const onEnd = () => {
      if (startY !== null && dist > PULL_THRESHOLD) refresh.current()
      reset()
    }
    scroller.addEventListener('touchstart', onStart, { passive: true })
    scroller.addEventListener('touchmove', onMove, { passive: true })
    scroller.addEventListener('touchend', onEnd)
    scroller.addEventListener('touchcancel', reset)
    return () => {
      scroller.removeEventListener('touchstart', onStart)
      scroller.removeEventListener('touchmove', onMove)
      scroller.removeEventListener('touchend', onEnd)
      scroller.removeEventListener('touchcancel', reset)
    }
  }, [root])

  return pull
}
