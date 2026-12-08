import { expect, test, type Page } from '@playwright/test'

// Friday 23 Oct 2026, so "today" in the weigh-in test is the 23rd.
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

test('weigh-in on Today shows the trend; past days can be added, corrected and removed', async ({ page }) => {
  await seed(page, { day_log: [{ date: '2026-10-22', weight_kg: 80, food_complete: false }] })
  const weight = page.getByRole('region', { name: 'Weight' })
  await weight.getByRole('button', { name: 'Weigh in' }).click()
  await weight.getByRole('textbox', { name: 'Weight in kg' }).fill('81')
  await weight.getByRole('button', { name: 'Save' }).click()
  // 80 + 0.1 × (81 − 80) = 80.1
  await expect(weight).toContainText('80.1')
  await expect(weight).toContainText('today 81.0')

  await weight.getByRole('link', { name: 'All weigh-ins' }).click()
  await page.getByRole('button', { name: '+ Add' }).click()
  await page.getByLabel('Date').fill('2026-10-20')
  await page.getByRole('textbox', { name: 'Weight (kg)' }).fill('79')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  // The trend now starts at 79 on the 20th: 21st carried, 22nd 79.1, 23rd 79.29 → 79.3
  await expect(page.getByRole('button', { name: /^Edit/ })).toHaveCount(3)
  await expect(page.getByRole('button', { name: 'Edit 23 Oct' }).or(page.getByRole('button', { name: /Edit Oct 23/ }))).toContainText('79.3')

  await page.getByRole('button', { name: /Edit (20 Oct|Oct 20)/ }).click()
  await page.getByRole('button', { name: 'Remove this weigh-in' }).click()
  await expect(page.getByRole('button', { name: /^Edit/ })).toHaveCount(2)
})

test('Today has no food logging, and old food links return home', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Calories' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '+ Log food' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Food' })).toHaveCount(0)
  await page.goto('/food')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('region', { name: 'Weight' })).toBeVisible()
})
