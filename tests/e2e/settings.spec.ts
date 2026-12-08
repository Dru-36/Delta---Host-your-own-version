import { expect, test, type Page } from '@playwright/test'

async function key(page: Page, digits: string) {
  for (const d of digits) await page.getByRole('dialog', { name: /Enter/ }).getByRole('button', { name: d, exact: true }).click()
}

test('your bar and plates persist and shape the plate line', async ({ page }) => {
  await page.goto('/settings')
  const gym = page.getByRole('region', { name: 'Gym' })
  await gym.getByRole('button', { name: '15 kg', exact: true }).first().click()
  await gym.getByRole('button', { name: '25 kg', exact: true }).click()
  await expect(gym.getByRole('button', { name: '25 kg', exact: true })).toHaveAttribute('aria-pressed', 'false')

  await page.reload()
  await expect(gym.getByRole('group', { name: 'Bar' }).getByRole('button', { name: '15 kg' })).toHaveAttribute('aria-pressed', 'true')
  await expect(gym.getByRole('button', { name: '25 kg', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await expect(gym.getByRole('button', { name: '20 kg', exact: true }).nth(1)).toHaveAttribute('aria-pressed', 'true')

  await page.goto('/workout')
  await page.getByRole('button', { name: 'Start without a routine' }).click()
  await page.getByRole('button', { name: '+ Add exercises' }).click()
  await page.getByRole('textbox', { name: 'Search exercises' }).fill('bench press barbell')
  await page.getByRole('button', { name: /^Bench Press \(Barbell\)/ }).click()
  await page.getByRole('button', { name: 'Add 1 exercise' }).click()
  await page.getByRole('button', { name: 'Set 1 kg' }).click()
  await key(page, '75')
  const plates = page.getByTestId('plates')
  await expect(plates).toContainText('Each side')
  await expect(plates.locator('span').filter({ hasText: /^20$/ })).toHaveCount(1)
  await expect(plates.locator('span').filter({ hasText: /^10$/ })).toHaveCount(1)
})

test('sleep need persists', async ({ page }) => {
  await page.goto('/settings')
  const profile = page.getByRole('region', { name: 'Profile' })
  await profile.getByRole('button', { name: '8½h' }).click()
  await expect(profile.getByRole('button', { name: '8½h' })).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(profile.getByRole('button', { name: '8½h' })).toHaveAttribute('aria-pressed', 'true')
  await expect(profile.getByRole('button', { name: 'Auto' })).toHaveAttribute('aria-pressed', 'false')
})

test('appearance: picking Dark switches to Lab Night and persists', async ({ page }) => {
  await page.goto('/settings')
  const appearance = page.getByRole('region', { name: 'Appearance' })
  await appearance.getByRole('button', { name: /^Dark/ }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(appearance.getByRole('button', { name: /^Dark/ })).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await appearance.getByRole('button', { name: /^Light/ }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})
