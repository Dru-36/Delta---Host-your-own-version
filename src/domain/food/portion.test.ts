import { describe, expect, it } from 'vitest'
import { byCookedWeight, byServings, forGrams, potTotals, roundMacros, unitToGrams } from './portion'

// Per 100 g, from the seed: toor dal (IFCT B021), ghee (IFCT T013), onion (IFCT G017).
const toor = { kcal: 330.8, protein_g: 21.7, carb_g: 55.23, fat_g: 1.56 }
const ghee = { kcal: 884.3, protein_g: 0, carb_g: 0, fat_g: 100 }
const onion = { kcal: 48, protein_g: 1.5, carb_g: 9.56, fat_g: 0.24 }

describe('portion maths', () => {
  it('scales per-100 values to a weight', () => {
    const m = forGrams(toor, 150)
    expect(m.kcal).toBeCloseTo(496.2, 9)
    expect(m.protein_g).toBeCloseTo(32.55, 9)
    expect(m.carb_g).toBeCloseTo(82.845, 9)
    expect(m.fat_g).toBeCloseTo(2.34, 9)
  })

  it('converts household units', () => {
    expect(unitToGrams(2, 4.3)).toBeCloseTo(8.6) // 2 tsp ghee
  })

  it('totals a pot by hand-checked numbers', () => {
    // Toor dal 200 g + ghee 10 g + onion 110 g:
    // kcal = 661.6 + 88.43 + 52.8 = 802.83; protein = 43.4 + 0 + 1.65 = 45.05
    const pot = potTotals([
      { per100: toor, grams: 200 },
      { per100: ghee, grams: 10 },
      { per100: onion, grams: 110 },
    ])
    expect(pot.kcal).toBeCloseTo(802.83, 6)
    expect(pot.protein_g).toBeCloseTo(45.05, 6)
    expect(pot.fat_g).toBeCloseTo(3.12 + 10 + 0.264, 6)
    expect(pot.rawWeightG).toBe(320)
  })

  it('gives matching totals by servings and by cooked weight (PRD acceptance check)', () => {
    const pot = potTotals([
      { per100: toor, grams: 200 },
      { per100: ghee, grams: 10 },
      { per100: onion, grams: 110 },
    ])
    // The dal cooks down to 1200 g and makes 4 servings, so 1 serving is 300 g.
    const viaServings = byServings(pot, 4, 1)
    const viaWeight = byCookedWeight(pot, 1200, 300)
    for (const k of ['kcal', 'protein_g', 'carb_g', 'fat_g'] as const) expect(viaWeight[k]).toBeCloseTo(viaServings[k], 9)
    expect(viaServings.kcal).toBeCloseTo(802.83 / 4, 6)
    // Half a serving equals 150 g; decimals allowed.
    expect(byServings(pot, 4, 0.5).kcal).toBeCloseTo(byCookedWeight(pot, 1200, 150).kcal, 9)
  })

  it('rejects impossible pots', () => {
    expect(() => byServings({ kcal: 1, protein_g: 0, carb_g: 0, fat_g: 0 }, 0, 1)).toThrow()
    expect(() => byCookedWeight({ kcal: 1, protein_g: 0, carb_g: 0, fat_g: 0 }, 0, 1)).toThrow()
  })

  it('rounds stored values to one decimal', () => {
    expect(roundMacros({ kcal: 200.7075, protein_g: 11.2625, carb_g: 20.71, fat_g: 0.78 })).toEqual({
      kcal: 200.7,
      protein_g: 11.3,
      carb_g: 20.7,
      fat_g: 0.8,
    })
  })
})
