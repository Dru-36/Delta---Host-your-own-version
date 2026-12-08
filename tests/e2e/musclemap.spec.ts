import { expect, test, type Page } from '@playwright/test'

async function key(page: Page, digits: string) {
  for (const d of digits) await page.getByRole('dialog', { name: /Enter/ }).getByRole('button', { name: d, exact: true }).click()
}

async function logBench(page: Page) {
  await page.goto('/workout')
  await page.getByRole('button', { name: 'Start without a routine' }).click()
  await page.getByRole('button', { name: '+ Add exercises' }).click()
  await page.getByRole('textbox', { name: 'Search exercises' }).fill('bench press barbell')
  await page.getByRole('button', { name: /^Bench Press \(Barbell\)/ }).click()
  await page.getByRole('button', { name: 'Add 1 exercise' }).click()
  await page.getByRole('button', { name: 'Set 1 kg' }).click()
  await key(page, '100')
  await page.getByRole('button', { name: 'Next' }).click()
  await key(page, '5')
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Tick set 1' }).click()
  await expect(page.getByRole('button', { name: 'Untick set 1' })).toBeVisible()
  await page.getByRole('button', { name: 'Finish', exact: true }).click()
  await page.getByRole('dialog', { name: 'Finish workout?' }).getByRole('button', { name: 'Finish' }).click()
  await expect(page).toHaveURL(/\/summary$/)
}

test('the muscle map shades what a workout and a week trained, with a list behind a chip', async ({ page }) => {
  await logBench(page)

  // Finish summary: one working set of chest, half a set each for the secondary muscles.
  await expect(page.getByRole('button', { name: 'Chest, 1 set' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Triceps, 0.5 sets' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Calves, no sets' })).toBeVisible()
  await page.getByRole('button', { name: 'Chest, 1 set' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Chest · 1 set')).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByText('Chest · 1 set')).toHaveCount(0)
  await page.getByRole('button', { name: 'List' }).click()
  await expect(page.getByText('Chest', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Chest, 1 set' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Done' }).click()

  // Progress › Training: this week's map with each exercise behind the muscle, and the ranked list under Table.
  await page.getByRole('link', { name: 'Progress' }).click()
  await page.getByRole('tab', { name: 'Training' }).click()
  await page.getByRole('button', { name: 'Chest, 1 set' }).click()
  await expect(page.getByText('Chest · 1 set')).toBeVisible()
  await expect(page.getByText('Bench Press (Barbell)', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Table' }).last().click()
  await expect(page.getByRole('cell', { name: 'Chest' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Chest, 1 set' })).toHaveCount(0)
})
