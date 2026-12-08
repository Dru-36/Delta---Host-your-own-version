import { useEffect, useState, type CSSProperties } from 'react'

/** Loads quicker than this never show a skeleton, so a fast read doesn't flash grey. */
const DELAY_MS = 300

/** True while `loading` has lasted longer than 300 ms. */
export function useShowSkeleton(loading: boolean) {
  const [late, setLate] = useState(false)
  useEffect(() => {
    if (!loading) return
    const t = setTimeout(() => setLate(true), DELAY_MS)
    return () => clearTimeout(t)
  }, [loading])
  return loading && late
}

/**
 * A grey stand-in for text or a chart. Inline by default and sized to the line it replaces,
 * so the real content takes exactly its place. Pulses only when motion is welcome.
 */
export function Bone({ className = '', style }: { className?: string; style?: CSSProperties }) {
  return <span aria-hidden style={style} className={`inline-block h-[0.9em] rounded-[4px] bg-surface-2 align-middle motion-safe:animate-pulse ${className}`} />
}
