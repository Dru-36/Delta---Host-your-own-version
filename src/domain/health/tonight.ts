// The evening coach card: tonight's bedtime sentence and how sleep debt has moved since Monday. Pure.
import { SLEEP } from './config'

/** From this local hour the coach card is about tonight's sleep rather than the day's strain. */
export const EVENING_HOUR = 18

/** Debt below this is "none" (the same threshold at which the debt clears). */
export const DEBT_SHOWN_MIN = SLEEP.debtClearMin

/** A change in debt smaller than this many minutes reads as "same". */
export const DEBT_SAME_WITHIN_MIN = 5

/** The card's one sentence for the evening. */
export function tonightSentence(bedtime: string, debtMin: number, strainReached: boolean): string {
  const lead = strainReached ? 'Strain target reached. ' : ''
  return debtMin >= DEBT_SHOWN_MIN
    ? `${lead}In bed by ${bedtime} to pay back some of this week’s sleep debt.`
    : `${lead}In bed by ${bedtime} to wake recovered.`
}

export type DebtChange = { dir: 'up' | 'down' | 'same'; min: number }

/**
 * Debt now against Monday morning's, in whole minutes. Null without Monday's figure (or when the
 * date is the Monday itself, where the caller passes null).
 */
export function debtChange(nowMin: number, mondayMin: number | null): DebtChange | null {
  if (mondayMin == null || !Number.isFinite(mondayMin) || !Number.isFinite(nowMin)) return null
  const diff = Math.round(nowMin) - Math.round(mondayMin)
  if (Math.abs(diff) < DEBT_SAME_WITHIN_MIN) return { dir: 'same', min: 0 }
  return { dir: diff > 0 ? 'up' : 'down', min: Math.abs(diff) }
}
