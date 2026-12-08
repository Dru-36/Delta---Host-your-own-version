import { describe, expect, it } from 'vitest'
import { db } from '../../db/db'
import { setCurrentUserId } from '../../db/repo'
import { SYNCED_TABLES } from '../../db/types'
import { repo } from '../../db/repo'
import { completeOnboarding } from '../body/ops'
import { buildCsvFiles, buildJson, toCsv } from './exportData'

describe('toCsv', () => {
  it('quotes commas, quotes and newlines, and writes JSON for arrays', () => {
    const csv = toCsv([
      { id: 'a', name: 'Curl, hammer', note: 'said "hi"\nok', muscles: ['biceps', 'forearms'], kg: 12.5, gone: null },
    ])
    expect(csv).toBe(
      'id,name,note,muscles,kg,gone\r\n' + 'a,"Curl, hammer","said ""hi""\nok","[""biceps"",""forearms""]",12.5,\r\n',
    )
  })
})

describe('full export', () => {
  it('has every synced table, every row (soft-deleted too), in JSON and CSV', async () => {
    await Promise.all(db.tables.map((t) => t.clear()))
    setCurrentUserId('user-1')
    await completeOnboarding({
      facts: { sex: 'male', weightKg: 80, heightCm: 178, dateOfBirth: '1996-03-15', activity: 'moderate' },
      kcal: 2740, macros: { protein_g: 144, carb_g: 370, fat_g: 76 }, override: null,
    })
    const egg = await repo.insert('food_item', {
      name: 'Egg, "large"',
      kind: 'ingredient',
      basis: '100g',
      kcal: 143,
      protein_g: 12.6,
      carb_g: 0.7,
      fat_g: 9.5,
      barcode: null,
      source: 'test',
      archived: false,
    })
    const entry = await repo.insert('diary_entry', {
      date: '2026-10-04',
      meal: 'breakfast',
      food_item_id: egg.id,
      recipe_id: null,
      log_method: 'grams',
      quantity: 100,
      food_unit_id: null,
      grams: 100,
      kcal: 143,
      protein_g: 12.6,
      carb_g: 0.7,
      fat_g: 9.5,
      batch_snapshot: null,
    })
    await db.diary_entry.update(entry.id, { deleted_at: '2026-10-04T10:00:00.000Z' })

    await repo.insert('body_measurement', { id: 'm1', date: '2026-10-04', site: 'waist', cm: 84 })

    const json = await buildJson()
    expect(Object.keys(json.tables).sort()).toEqual([...SYNCED_TABLES].sort())
    expect(json.tables.profile).toHaveLength(1)
    expect(json.tables.diary_entry).toHaveLength(1) // soft-deleted rows are kept, marked by deleted_at
    expect(json.tables.target![0]).toMatchObject({ kcal: 2740, source: 'formula' })

    const csv = await buildCsvFiles()
    expect(Object.keys(csv).sort()).toEqual(SYNCED_TABLES.map((t) => `${t}.csv`).sort())
    expect(csv['food_item.csv']).toContain('"Egg, ""large"""')
    expect(csv['day_log.csv']!.split('\r\n')[0]).toContain('weight_kg')
    expect(csv['profile.csv']).toContain('moderate')
    expect(json.tables.body_measurement).toHaveLength(1)
    expect(csv['body_measurement.csv']).toContain('waist')
  })
})
