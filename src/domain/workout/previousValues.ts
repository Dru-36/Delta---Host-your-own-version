import { isWarmup, type SetValues } from './sets'

/**
 * For each set in the current exercise, the matching set from the last session that had this
 * exercise. Warm-ups and working sets are numbered separately, so the 1st working set is
 * compared with last time's 1st working set even if the number of warm-ups changed.
 *
 * `previous` and `current` must be in set order.
 */
export function matchPrevious<T extends Pick<SetValues, 'set_type'>, P extends Pick<SetValues, 'set_type'>>(
  previous: P[],
  current: T[],
): (P | null)[] {
  const prevWarmups = previous.filter(isWarmup)
  const prevWorking = previous.filter((s) => !isWarmup(s))
  let w = 0
  let k = 0
  return current.map((s) => (isWarmup(s) ? (prevWarmups[w++] ?? null) : (prevWorking[k++] ?? null)))
}
