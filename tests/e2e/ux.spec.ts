import { expect, test, type Page } from '@playwright/test'

async function openRoutineMenu(page: Page) {
  await page.goto('/workout')
  await page.getByRole('button', { name: '+ New routine' }).click()
  await expect(page.getByRole('textbox', { name: 'Routine name' })).toBeVisible()
  await page.goto('/workout')
  await page.getByRole('button', { name: 'Options for New routine' }).click()
  const sheet = page.getByRole('dialog', { name: 'New routine' })
  await expect(sheet).toBeVisible()
  return sheet
}

/** Drags the sheet's title bar down by `dy` px over `steps` pointer moves, once it has risen. */
async function dragTitle(page: Page, dy: number, steps: number) {
  await expect(page.locator('.sheet-panel')).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)')
  const box = (await page.getByRole('dialog').getByRole('heading').boundingBox())!
  await page.mouse.move(box.x + 20, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + 20, box.y + box.height / 2 + dy, { steps })
  await page.mouse.up()
}

test('a sheet closes when dragged down far enough, and springs back when not', async ({ page }) => {
  const sheet = await openRoutineMenu(page)
  await dragTitle(page, 24, 6)
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Duplicate' })).toBeInViewport()

  await dragTitle(page, 260, 12)
  await expect(sheet).toBeHidden()
})

test('discarding a workout is immediate, and Undo brings it back', async ({ page }) => {
  await page.goto('/workout')
  await page.getByRole('button', { name: 'Start without a routine' }).click()
  await page.getByRole('button', { name: '+ Add exercises' }).click()
  await page.getByRole('textbox', { name: 'Search exercises' }).fill('deadlift barbell')
  await page.getByRole('button', { name: /^Deadlift \(Barbell\)/ }).click()
  await page.getByRole('button', { name: 'Add 1 exercise' }).click()

  await page.getByRole('button', { name: 'Discard workout' }).click()
  await expect(page).toHaveURL(/\/workout$/)
  await expect(page.getByRole('button', { name: 'Start without a routine' })).toBeVisible()
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()

  await expect(page).toHaveURL(/\/workout\/session/)
  await expect(page.getByTestId('set-row')).not.toHaveCount(0)
  await expect(page.getByRole('status').getByRole('button', { name: 'Undo' })).toHaveCount(0)
})

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('a sheet appears in place and closes without sliding', async ({ page }) => {
    const sheet = await openRoutineMenu(page)
    expect(await page.locator('.sheet-panel').evaluate((el) => el.style.transform)).toBe('translate3d(0px, 0px, 0px)')
    await sheet.getByRole('button', { name: 'Close' }).click()
    expect(await page.getByRole('dialog').count()).toBe(0)
  })
})

test('a quick flick closes a sheet, and so does its close button', async ({ page }) => {
  const sheet = await openRoutineMenu(page)
  await dragTitle(page, 40, 2)
  await expect(sheet).toBeHidden()

  await page.getByRole('button', { name: 'Options for New routine' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect(sheet).toBeHidden()
})
