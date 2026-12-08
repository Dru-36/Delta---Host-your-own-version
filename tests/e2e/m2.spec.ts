import { expect, test, type Page } from '@playwright/test'

async function key(page: Page, digits: string) {
  for (const d of digits) await page.getByRole('dialog', { name: /Enter/ }).getByRole('button', { name: d, exact: true }).click()
}

async function enter(page: Page, set: number, kg: string, reps: string) {
  await page.getByRole('button', { name: `Set ${set} kg` }).first().click()
  await key(page, kg)
  await page.getByRole('button', { name: 'Next' }).click()
  await key(page, reps)
  await page.getByRole('button', { name: 'Done' }).click()
}

async function startWith(page: Page, search: string, name: RegExp) {
  await page.goto('/workout')
  await page.getByRole('button', { name: 'Start without a routine' }).click()
  await page.getByRole('button', { name: '+ Add exercises' }).click()
  await page.getByRole('textbox', { name: 'Search exercises' }).fill(search)
  await page.getByRole('button', { name }).click()
  await page.getByRole('button', { name: /Add 1 exercise/ }).click()
}

async function finish(page: Page) {
  await page.getByRole('button', { name: 'Finish', exact: true }).click()
  await page.getByRole('dialog', { name: 'Finish workout?' }).getByRole('button', { name: 'Finish' }).click()
  await expect(page).toHaveURL(/\/workout\/history\/[^/]+\/summary/)
}

/** Opens the finished workout's history entry from its summary. */
async function openDetail(page: Page) {
  await page.getByRole('button', { name: 'Done' }).waitFor()
  await page.goto(page.url().replace(/\/summary$/, ''))
}

async function tick(page: Page, n: number) {
  await page.getByRole('button', { name: `Tick set ${n}` }).first().click()
  await expect(page.getByRole('button', { name: `Untick set ${n}` }).first()).toBeVisible()
}

test('a PR is flagged on tick, a heavier warm-up is not, and charts render', async ({ page }) => {
  // Baseline workout: 100 × 5.
  await startWith(page, 'bench press barbell', /^Bench Press \(Barbell\)/)
  await enter(page, 1, '100', '5')
  await tick(page, 1)
  await expect(page.getByTestId('pr-badge')).toHaveCount(0)
  await finish(page)

  // Second workout: a 120 kg warm-up, then 102.5 × 5.
  await startWith(page, 'bench press barbell', /^Bench Press \(Barbell\)/)
  await page.getByRole('button', { name: 'Set 1 options' }).click()
  await page.getByRole('button', { name: 'Warm-up' }).click()
  await enter(page, 1, '120', '2')
  await tick(page, 1)
  await expect(page.getByTestId('pr-badge')).toHaveCount(0)

  await page.getByRole('button', { name: '+ Add set' }).click()
  await enter(page, 2, '102.5', '5')
  await tick(page, 2)
  await expect(page.getByTestId('pr-badge')).toHaveCount(1)
  await expect(page.getByTestId('pr-badge')).toHaveText('Heaviest')
  await finish(page)
  await expect(page.getByRole('heading', { name: 'Records' })).toBeVisible()
  await expect(page.getByText('Heaviest')).toBeVisible()

  // History shows the PR count; the exercise screen shows charts and records.
  await page.goto('/workout/history')
  await expect(page.getByRole('link', { name: /3 personal records/ })).toBeVisible()
  await page.goto('/workout/exercises')
  await page.getByRole('textbox', { name: 'Search exercises' }).fill('bench press barbell')
  await page.getByRole('link', { name: /^Bench Press \(Barbell\)/ }).click()
  // History marks each workout's best working set and its estimated 1RM: 102.5 × 5 → 120 kg, the warm-up ignored.
  await expect(page.getByText(/e1RM 120 kg/)).toBeVisible()
  await expect(page.getByText('Best', { exact: true })).toBeVisible()
  await page.getByRole('tab', { name: 'Charts' }).click()
  await expect(page.getByRole('img', { name: /Estimated 1RM: 2 points/ })).toBeVisible()
  await page.getByRole('tab', { name: 'Records' }).click()
  await expect(page.getByText('102.5 kg').first()).toBeVisible()

  await page.goto('/progress')
  await page.getByRole('tab', { name: 'Training' }).click()
  await expect(page.getByRole('img', { name: /Workouts per week/ })).toBeVisible()
  // One lift trained, so its name is in the title; 100 × 5 (117 kg) to 102.5 × 5 (120 kg).
  await expect(page.getByRole('heading', { name: 'Estimated 1RM · Bench Press (Barbell)' })).toBeVisible()
  await expect(page.getByText('+3 kg over 3M')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Volume per week' })).toBeVisible()
  await expect(page.getByText('Recent PRs')).toBeVisible()
})

test('supersets show as linked in a workout', async ({ page }) => {
  await page.goto('/workout')
  await page.getByRole('button', { name: 'Start without a routine' }).click()
  await page.getByRole('button', { name: '+ Add exercises' }).click()
  await page.getByRole('textbox', { name: 'Search exercises' }).fill('bicep curl dumbbell')
  await page.getByRole('button', { name: /^Bicep Curl \(Dumbbell\)/ }).click()
  await page.getByRole('textbox', { name: 'Search exercises' }).fill('triceps pushdown rope')
  await page.getByRole('button', { name: /^Triceps Pushdown \(Rope\)/ }).click()
  await page.getByRole('button', { name: /Add 2 exercises/ }).click()

  await page.getByRole('button', { name: 'Options for Bicep Curl (Dumbbell)' }).click()
  await page.getByRole('button', { name: 'Superset with next exercise' }).click()
  const cards = page.getByTestId('exercise-card')
  await expect(cards.nth(0)).toHaveAttribute('data-superset', 'first')
  await expect(cards.nth(1)).toHaveAttribute('data-superset', 'rest')
  await expect(page.getByText('Superset', { exact: true })).toBeVisible()
})

test('editing a past workout changes its volume', async ({ page }) => {
  await startWith(page, 'squat barbell back', /^Back Squat \(Barbell\)/)
  await enter(page, 1, '100', '5')
  await tick(page, 1)
  await finish(page)
  await openDetail(page)
  await expect(page.getByText('500 kg')).toBeVisible()

  await page.getByRole('link', { name: 'Edit workout' }).click()
  await page.getByRole('button', { name: '+ Add set' }).click()
  await tick(page, 2) // copies 100 × 5 from the set above
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByText('1,000 kg')).toBeVisible()
})
