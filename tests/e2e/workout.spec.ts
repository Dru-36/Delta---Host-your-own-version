import { expect, test, type Page } from '@playwright/test'

async function key(page: Page, digits: string) {
  for (const d of digits) await page.getByRole('dialog', { name: /Enter/ }).getByRole('button', { name: d, exact: true }).click()
}

async function buildRoutine(page: Page) {
  await page.goto('/workout')
  await page.getByRole('button', { name: '+ New routine' }).click()
  const name = page.getByRole('textbox', { name: 'Routine name' })
  await name.fill('Push')
  await name.blur()
  await page.getByRole('button', { name: '+ Add exercises' }).click()
  await page.getByRole('textbox', { name: 'Search exercises' }).fill('bench press barbell')
  await page.getByRole('button', { name: /^Bench Press \(Barbell\)/ }).click()
  await page.getByRole('button', { name: 'Add 1 exercise' }).click()
  await expect(page.getByRole('heading', { name: 'Bench Press (Barbell)' })).toBeVisible()
}

test('log a routine, then beat last time with one tap', async ({ page }) => {
  await buildRoutine(page)
  await page.getByRole('button', { name: 'Start this routine' }).click()
  await expect(page).toHaveURL(/\/workout\/session/)
  await expect(page.getByTestId('set-row')).toHaveCount(3)

  // Session 1: type 60 kg × 10 for set 1 with the keypad, then tick.
  await page.getByRole('button', { name: 'Set 1 kg' }).click()
  await key(page, '60')
  await page.getByRole('button', { name: 'Next' }).click()
  await key(page, '10')
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Tick set 1' }).click()
  await expect(page.getByRole('button', { name: 'Untick set 1' })).toBeVisible()

  // Rate how hard it was: 2 reps left in the tank.
  await page.getByRole('button', { name: 'Set 1 options' }).click()
  await page.getByRole('button', { name: 'Effort (RIR)' }).click()
  await page.getByRole('button', { name: 'RIR 2 · RPE 8' }).click()
  await expect(page.getByRole('button', { name: 'Set 1 effort' })).toHaveText('RIR 2')

  // Set 2: type 62.5 × 8.
  await page.getByRole('button', { name: 'Set 2 kg' }).click()
  await key(page, '62.5')
  await page.getByRole('button', { name: 'Next' }).click()
  await key(page, '8')
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Tick set 2' }).click()
  await expect(page.getByRole('button', { name: 'Untick set 2' })).toBeVisible()

  // Closing the app mid-session loses nothing.
  await page.reload()
  await expect(page.getByRole('button', { name: 'Untick set 1' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Set 2 kg' })).toHaveText('62.5')

  // Finish with set 3 unticked: it's dropped, and the routine prompt appears once.
  await page.getByRole('button', { name: 'Finish', exact: true }).click()
  await expect(page.getByText('1 unticked set will be dropped.')).toBeVisible()
  await page.getByRole('dialog', { name: 'Finish workout?' }).getByRole('button', { name: 'Finish' }).click()
  await expect(page).toHaveURL(/\/summary$/)
  await page.getByRole('button', { name: 'Keep as is' }).click()
  await expect(page.getByRole('button', { name: 'Update routine' })).toHaveCount(0)
  await page.goto(page.url().replace(/\/summary$/, ''))
  await expect(page.getByText('60 × 10')).toBeVisible()
  await expect(page.getByText('62.5 × 8')).toBeVisible()
  await expect(page.getByText('RIR 2', { exact: true })).toBeVisible()

  // Session 2: the target is one more rep than last time, and one tap logs it.
  await page.goto('/workout')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  const firstRow = page.getByTestId('set-row').first()
  await expect(firstRow).toContainText('60 × 10')
  await expect(firstRow.getByRole('button', { name: 'Set 1 reps' })).toHaveText('11')
  await expect(page.getByTestId('last-time')).toHaveText('Last 60 × 10 · 62.5 × 8 · RIR 2')
  await page.getByRole('button', { name: 'Tick set 1' }).click()
  await expect(page.getByRole('button', { name: 'Untick set 1' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Set 1 kg' })).toHaveText('60')
  await expect(page.getByRole('button', { name: 'Set 1 reps' })).toHaveText('11')
  // 60 × 11 is also a best estimated 1RM, and no rest timer starts on tick.
  await expect(firstRow.getByTestId('pr-badge')).toHaveText('Best 1RM')
  await expect(page.getByRole('timer')).toHaveCount(0)

  // A Resume bar follows the user to other tabs.
  await page.getByRole('link', { name: 'Progress' }).click()
  await expect(page.getByRole('link', { name: /Workout in progress/ })).toBeVisible()
})

test('stepper adjusts by 2.5 kg and new sets copy the set above', async ({ page }) => {
  await page.goto('/workout')
  await page.getByRole('button', { name: 'Start without a routine' }).click()
  await page.getByRole('button', { name: '+ Add exercises' }).click()
  await page.getByRole('textbox', { name: 'Search exercises' }).fill('squat barbell back')
  await page.getByRole('button', { name: /^Back Squat \(Barbell\)/ }).click()
  await page.getByRole('button', { name: 'Add 1 exercise' }).click()

  await page.getByRole('button', { name: 'Set 1 kg' }).click()
  await key(page, '100')
  await page.getByRole('button', { name: 'plus 2.5' }).click()
  await expect(page.getByTestId('keypad-display')).toHaveText('102.5')
  await page.getByRole('button', { name: 'Next' }).click()
  await key(page, '5')
  await page.getByRole('button', { name: 'Done' }).click()

  await page.getByRole('button', { name: '+ Add set' }).click()
  await expect(page.getByRole('button', { name: 'Set 2 kg' })).toHaveText('102.5')
  await expect(page.getByRole('button', { name: 'Set 2 reps' })).toHaveText('5')
})

test('the exercise library is seeded and searchable', async ({ page }) => {
  await page.goto('/workout/exercises')
  await page.getByRole('textbox', { name: 'Search exercises' }).fill('lat pulldown')
  await expect(page.getByRole('link', { name: /Lat Pulldown \(Wide Grip\)/ })).toBeVisible()
})

test('a deleted workout can be restored from Settings', async ({ page }) => {
  await page.goto('/workout')
  await page.getByRole('button', { name: 'Start without a routine' }).click()
  await page.getByRole('button', { name: '+ Add exercises' }).click()
  await page.getByRole('textbox', { name: 'Search exercises' }).fill('deadlift barbell')
  await page.getByRole('button', { name: /^Deadlift \(Barbell\)/ }).click()
  await page.getByRole('button', { name: 'Add 1 exercise' }).click()
  await page.getByRole('button', { name: 'Set 1 kg' }).click()
  await key(page, '140')
  await page.getByRole('button', { name: 'Next' }).click()
  await key(page, '3')
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Tick set 1' }).click()
  await expect(page.getByRole('button', { name: 'Untick set 1' })).toBeVisible()
  await page.getByRole('button', { name: 'Finish', exact: true }).click()
  await page.getByRole('dialog', { name: 'Finish workout?' }).getByRole('button', { name: 'Finish' }).click()
  await expect(page).toHaveURL(/\/summary$/)
  await page.goto(page.url().replace(/\/summary$/, ''))

  // Deleting asks nothing; the toast offers Undo.
  await page.getByRole('button', { name: 'Delete workout' }).click()
  await expect(page.getByText('No workouts logged yet.')).toBeVisible()
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('a[href^="/workout/history/"]')).toHaveCount(1)

  await page.locator('a[href^="/workout/history/"]').first().click()
  await page.getByRole('button', { name: 'Delete workout' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Workout deleted' })).toBeVisible()
  await expect(page.getByText('No workouts logged yet.')).toBeVisible()

  await page.goto('/settings')
  await page.getByRole('link', { name: /Recently deleted/ }).click()
  await page.getByRole('button', { name: 'Restore' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Restored' })).toBeVisible()

  await page.goto('/workout/history')
  await page.locator('a[href^="/workout/history/"]').first().click()
  await expect(page.getByText('140 × 3')).toBeVisible()
})

test('plates per side on the keypad, and warm-ups from the exercise menu', async ({ page }) => {
  await buildRoutine(page)
  await page.getByRole('button', { name: 'Start this routine' }).click()
  await expect(page.getByTestId('set-row')).toHaveCount(3)

  // Typing a barbell weight shows the plates for each side as you go.
  await page.getByRole('button', { name: 'Set 1 kg' }).click()
  await key(page, '100')
  await expect(page.getByTestId('plates')).toHaveText(/Each side\s*25\s*15/)
  await page.getByRole('button', { name: 'Next' }).click()
  await key(page, '5')
  await page.getByRole('button', { name: 'Done' }).click()

  // Warm-ups ramp to the working weight, ready to tick.
  await page.getByRole('button', { name: 'Options for Bench Press (Barbell)' }).click()
  await page.getByRole('button', { name: 'Add warm-up sets to 100 kg' }).click()
  await expect(page.getByTestId('set-row')).toHaveCount(7)
  await expect(page.getByRole('button', { name: 'Set 1 kg' })).toHaveText('20')
  await expect(page.getByRole('button', { name: 'Set 4 kg' })).toHaveText('80')
  await expect(page.getByRole('button', { name: 'Set 5 kg' })).toHaveText('100')
})

test('a routine exercise on linear progression adds weight at the same reps, and says why', async ({ page }) => {
  await buildRoutine(page)
  await page.getByRole('button', { name: 'Progression for Bench Press (Barbell)' }).click()
  await page.getByRole('button', { name: /Linear progression/ }).click()
  await expect(page.getByRole('button', { name: 'Progression for Bench Press (Barbell)' })).toContainText('Linear progression')

  await page.getByRole('button', { name: 'Start this routine' }).click()
  await page.getByRole('button', { name: 'Set 1 kg' }).click()
  await key(page, '60')
  await page.getByRole('button', { name: 'Next' }).click()
  await key(page, '5')
  await page.getByRole('button', { name: 'Done' }).click()
  await page.getByRole('button', { name: 'Tick set 1' }).click()
  await page.getByRole('button', { name: 'Finish', exact: true }).click()
  await page.getByRole('dialog', { name: 'Finish workout?' }).getByRole('button', { name: 'Finish' }).click()
  // The routine shrinks to the one set done, and keeps its rule.
  await page.getByRole('button', { name: 'Update routine' }).click()
  await expect(page.getByRole('button', { name: 'Update routine' })).toHaveCount(0)

  await page.goto('/workout')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.getByTestId('set-row')).toHaveCount(1)
  await expect(page.getByTestId('progression')).toHaveText('All sets hit their reps: +2.5 kg')
  // The suggestion lands in the kg and reps cells; the row's muted column keeps last time's set.
  await expect(page.getByRole('button', { name: 'Set 1 kg' })).toHaveText('62.5')
  await expect(page.getByRole('button', { name: 'Set 1 reps' })).toHaveText('5')
})

test('the finish summary shows working sets and a record, and Done returns to Today', async ({ page }) => {
  await page.goto('/workout')
  await page.getByRole('button', { name: 'Start without a routine' }).click()
  await page.getByRole('button', { name: '+ Add exercises' }).click()
  await page.getByRole('textbox', { name: 'Search exercises' }).fill('bench press barbell')
  await page.getByRole('button', { name: /^Bench Press \(Barbell\)/ }).click()
  await page.getByRole('button', { name: 'Add 1 exercise' }).click()
  const log = async (kg: string, reps: string) => {
    await page.getByRole('button', { name: 'Set 1 kg' }).click()
    await key(page, kg)
    await page.getByRole('button', { name: 'Next' }).click()
    await key(page, reps)
    await page.getByRole('button', { name: 'Done' }).click()
    await page.getByRole('button', { name: 'Tick set 1' }).click()
    await expect(page.getByRole('button', { name: 'Untick set 1' })).toBeVisible()
    await page.getByRole('button', { name: 'Finish', exact: true }).click()
    await page.getByRole('dialog', { name: 'Finish workout?' }).getByRole('button', { name: 'Finish' }).click()
    await expect(page).toHaveURL(/\/summary$/)
  }
  await log('100', '5')
  await expect(page.getByText('Day 1 of your streak', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page).toHaveURL('/')

  await page.goto('/workout')
  await page.getByRole('button', { name: 'Start without a routine' }).click()
  await page.getByRole('button', { name: '+ Add exercises' }).click()
  await page.getByRole('textbox', { name: 'Search exercises' }).fill('bench press barbell')
  await page.getByRole('button', { name: /^Bench Press \(Barbell\)/ }).click()
  await page.getByRole('button', { name: 'Add 1 exercise' }).click()
  await log('105', '5')
  await expect(page.getByText('Sets', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Records' })).toBeVisible()
  await expect(page.getByText('Heaviest').first()).toBeVisible()
  await expect(page.getByTestId('outcome')).toContainText('+5 kg')
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page).toHaveURL('/')

  // History groups the week's workouts; a past workout names its records and muscles, and reopens its summary.
  await page.goto('/workout/history')
  await expect(page.getByRole('heading', { name: 'This week · 2 workouts' })).toBeVisible()
  await page.getByRole('link', { name: /personal record/ }).first().click()
  await expect(page.getByText('Muscles worked')).toBeVisible()
  await page.getByRole('link', { name: 'View summary' }).click()
  await expect(page).toHaveURL(/\/summary$/)
})

test('a second session of a routine shows Since last time, and a changed routine offers the update', async ({ page }) => {
  await buildRoutine(page)
  const runOnce = async (kg: string, setsToTick: number) => {
    await page.goto('/workout')
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    for (let n = 1; n <= setsToTick; n++) {
      await page.getByRole('button', { name: `Set ${n} kg` }).click()
      await key(page, kg)
      await page.getByRole('button', { name: 'Next' }).click()
      await key(page, '8')
      await page.getByRole('button', { name: 'Done' }).click()
      await page.getByRole('button', { name: `Tick set ${n}` }).click()
      await expect(page.getByRole('button', { name: `Untick set ${n}` })).toBeVisible()
    }
    await page.getByRole('button', { name: 'Finish', exact: true }).click()
    await page.getByRole('dialog', { name: 'Finish workout?' }).getByRole('button', { name: 'Finish' }).click()
    await expect(page).toHaveURL(/\/summary$/)
  }
  // All three planned sets: the routine is unchanged, so no prompt and no comparison yet.
  await runOnce('60', 3)
  await expect(page.getByText('Since last time')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Update routine' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Done' }).click()

  // Two sets only: lighter in volume, and the routine differs.
  await runOnce('60', 2)
  await expect(page.getByText('Since last time')).toBeVisible()
  await expect(page.getByText(/^vs Push, /)).toBeVisible()
  await expect(page.getByText(/^−/).first()).toBeVisible()
  await expect(page.getByText('Today differed from Push.')).toBeVisible()
  await page.getByRole('button', { name: 'Update routine' }).click()
  await expect(page.getByText('Today differed from Push.')).toHaveCount(0)

  await page.goto('/workout')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.getByTestId('set-row')).toHaveCount(2)
})

test('a workout logged on a past day lands on its summary, dated that day, without the streak line', async ({ page }) => {
  // Friday 23 Oct 2026; the workout goes on Wednesday.
  await page.clock.setFixedTime(new Date('2026-10-23T19:00:00'))
  await page.goto('/')
  await page.getByRole('button', { name: /^W, 21 Oct/ }).click()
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
  await page.getByRole('button', { name: 'Finish', exact: true }).click()
  await page.getByRole('dialog', { name: 'Finish workout?' }).getByRole('button', { name: 'Finish' }).click()

  await expect(page).toHaveURL(/\/summary$/)
  await expect(page.getByText(/Wednesday/)).toBeVisible()
  await expect(page.getByText(/of your streak/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page).toHaveURL('/')
  // Back doesn't reopen the finished workout.
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Finish', exact: true })).toHaveCount(0)
})
