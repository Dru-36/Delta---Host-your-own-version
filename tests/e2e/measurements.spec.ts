import { expect, test, type Page } from '@playwright/test'

// Friday 23 Oct 2026.
const NOW = '2026-10-23T19:00:00'

/** Writes rows straight into the app's IndexedDB (after the app has created it), then reloads. */
async function seed(page: Page, rows: Record<string, Record<string, unknown>[]>) {
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Settings', exact: true })).toBeVisible()
  await page.evaluate(async (rows) => {
    const db = await new Promise<IDBDatabase>((ok, fail) => {
      const r = indexedDB.open('tracker')
      r.onsuccess = () => ok(r.result)
      r.onerror = () => fail(r.error)
    })
    const now = new Date().toISOString()
    const tx = db.transaction(Object.keys(rows), 'readwrite')
    for (const [table, list] of Object.entries(rows))
      for (const row of list)
        tx.objectStore(table).put({ id: crypto.randomUUID(), user_id: 'local', created_at: now, updated_at: now, deleted_at: null, synced_at: null, ...row })
    await new Promise((ok, fail) => { tx.oncomplete = ok; tx.onerror = fail })
    db.close()
  }, rows)
  await page.reload()
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(NOW))
})

test('measurements: add, correct, clear and undo', async ({ page }) => {
  await page.goto('/body/weight')
  await expect(page.getByRole('heading', { name: 'Body' })).toBeVisible()
  await page.getByRole('tab', { name: 'Measurements' }).click()
  await page.getByRole('button', { name: 'Add measurements' }).click()
  await page.getByRole('textbox', { name: 'Waist in cm' }).fill('84')
  await page.getByRole('textbox', { name: 'Chest in cm' }).fill('102')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  const day = page.getByRole('button', { name: /^Measurements / })
  await expect(day).toContainText('Waist 84.0 · Chest 102.0')

  await day.click()
  await page.getByRole('textbox', { name: 'Waist in cm' }).fill('83.5')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(day).toContainText('Waist 83.5 · Chest 102.0')

  await day.click()
  await page.getByRole('textbox', { name: 'Chest in cm' }).fill('')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(day).not.toContainText('Chest')
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
  await expect(day).toContainText('Chest 102.0')

  await page.getByRole('button', { name: 'Add measurements' }).click()
  await page.getByRole('textbox', { name: 'Waist in cm' }).fill('5')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('alert')).toContainText('10 and 250')
})

test('Progress › Body charts each site, with the change over the range', async ({ page }) => {
  const waist = (date: string, cm: number) => ({ date, site: 'waist', cm })
  await seed(page, {
    body_measurement: [waist('2026-09-25', 86), waist('2026-10-09', 85), waist('2026-10-22', 84)],
    day_log: [
      { date: '2026-09-25', weight_kg: 82, food_complete: false },
      { date: '2026-10-22', weight_kg: 80, food_complete: false },
    ],
  })
  await page.goto('/progress?view=body')
  await expect(page.getByRole('heading', { name: 'Waist' })).toBeVisible()
  await expect(page.getByText('−2.0 cm over 3M')).toBeVisible()
  await expect(page.getByText(/^[−+]\d+\.\d kg over 3M$/)).toBeVisible()
  await page.getByRole('link', { name: 'All weigh-ins' }).click()
  await expect(page).toHaveURL(/\/body\/weight$/)
})

test('Progress › Body points to measurements when there are none', async ({ page }) => {
  await page.goto('/progress?view=body')
  await expect(page.getByText('on the Body screen to see them here.')).toBeVisible()
})
