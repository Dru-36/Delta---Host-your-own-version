import { expect, test } from '@playwright/test'

// Friday 23 Oct 2026.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-10-23T19:00:00'))
})

test('resting today starts a streak and the strip marks it; Undo returns to the start prompt', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Train or rest today to start a streak')).toBeVisible()
  await page.getByRole('button', { name: 'Rest today' }).click()
  await expect(page.getByRole('img', { name: '1-day streak' })).toBeVisible()
  await expect(page.getByText('Resting today')).toBeVisible()
  await expect(page.getByRole('button', { name: /^F, .*, rest day$/ })).toBeVisible()

  await page.getByRole('button', { name: 'Undo' }).first().click()
  await expect(page.getByText('Train or rest today to start a streak')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Rest today' })).toBeVisible()
})

test('a week allows two rest days, then says so', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Rest today' }).click()
  await page.getByRole('button', { name: /^W, 21 Oct/ }).click()
  await page.getByRole('button', { name: 'Mark as rest day' }).click()
  await page.getByRole('button', { name: /^T, 22 Oct/ }).click()
  await expect(page.getByText('2 rest days used this week')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mark as rest day' })).toHaveCount(0)
})
