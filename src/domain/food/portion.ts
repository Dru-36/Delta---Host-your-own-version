// Portion maths. Everything is per 100 g (or 100 ml for liquids) of the food as described.

export interface Macros {
  kcal: number
  protein_g: number
  carb_g: number
  fat_g: number
}

export const ZERO: Macros = { kcal: 0, protein_g: 0, carb_g: 0, fat_g: 0 }

const KEYS = ['kcal', 'protein_g', 'carb_g', 'fat_g'] as const

export function scaleMacros(m: Macros, factor: number): Macros {
  return { kcal: m.kcal * factor, protein_g: m.protein_g * factor, carb_g: m.carb_g * factor, fat_g: m.fat_g * factor }
}

export function addMacros(a: Macros, b: Macros): Macros {
  return { kcal: a.kcal + b.kcal, protein_g: a.protein_g + b.protein_g, carb_g: a.carb_g + b.carb_g, fat_g: a.fat_g + b.fat_g }
}

export function sumMacros(list: Macros[]): Macros {
  return list.reduce(addMacros, ZERO)
}

/** Nutrition of `grams` of a food given its per-100 values. */
export function forGrams(per100: Macros, grams: number): Macros {
  return scaleMacros(per100, grams / 100)
}

/** Grams for a count of a household unit. */
export function unitToGrams(count: number, gramsPerUnit: number): number {
  return count * gramsPerUnit
}

export interface PotIngredient {
  per100: Macros
  grams: number
}

/** The whole pot: totals of every ingredient, and its raw weight. */
export function potTotals(ingredients: PotIngredient[]): Macros & { rawWeightG: number } {
  return {
    ...sumMacros(ingredients.map((i) => forGrams(i.per100, i.grams))),
    rawWeightG: ingredients.reduce((t, i) => t + i.grams, 0),
  }
}

/** Pot totals × servings eaten / servings made. */
export function byServings(pot: Macros, servingsMade: number, servingsEaten: number): Macros {
  if (servingsMade <= 0) throw new Error('servings made must be positive')
  return scaleMacros(pot, servingsEaten / servingsMade)
}

/** Pot totals × grams eaten / total cooked weight. */
export function byCookedWeight(pot: Macros, cookedWeightG: number, gramsEaten: number): Macros {
  if (cookedWeightG <= 0) throw new Error('cooked weight must be positive')
  return scaleMacros(pot, gramsEaten / cookedWeightG)
}

/** Stored values: kcal to 0.1, grams to 0.1. */
export function roundMacros(m: Macros): Macros {
  const out = { ...m }
  for (const k of KEYS) out[k] = Math.round(m[k] * 10) / 10
  return out
}
