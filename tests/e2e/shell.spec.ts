import { expect, test } from '@playwright/test'

test('the welcome shows the mark and what Delta is, then a tap opens Today', async ({ page }) => {
  await page.goto('/?welcome')
  const welcome = page.getByRole('dialog', { name: 'Welcome to Delta' })
  await expect(welcome.getByRole('img', { name: 'Delta' })).toBeVisible()
  await expect(welcome.getByRole('heading', { name: 'DELTA' })).toBeVisible()
  await expect(welcome.getByText('Better than last time.')).toBeVisible()
  await expect(welcome.getByText(/Log your training, read your Fitbit/)).toBeVisible()
  await welcome.click()
  await expect(welcome).toBeHidden()
  await expect(page.getByRole('link', { name: 'Settings', exact: true })).toBeVisible()
})

test('the welcome leaves by itself', async ({ page }) => {
  await page.goto('/?welcome')
  await expect(page.getByRole('dialog', { name: 'Welcome to Delta' })).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Welcome to Delta' })).toBeHidden({ timeout: 6000 })
})

test('tabs navigate and Settings opens from Today', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Today', { exact: true }).first()).toBeVisible()
  for (const tab of ['Workout', 'Progress']) {
    await page.getByRole('link', { name: tab }).click()
    await expect(page.getByRole('heading', { level: 1, name: tab })).toBeVisible()
  }
  await page.getByRole('link', { name: 'Today' }).click()
  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
})

test('nothing scrolls sideways', async ({ page }) => {
  for (const path of ['/', '/workout', '/food', '/progress', '/progress?view=training', '/body/weight', '/settings']) {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, path).toBeLessThanOrEqual(0)
  }
})

test('opens with no connection once the service worker is installed', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload() // let the worker take control
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('link', { name: 'Workout' })).toBeVisible()
})
