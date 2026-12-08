import { expect, test, type Page } from '@playwright/test'

// Friday 23 Oct 2026. The e2e build has no Supabase, so the food-log permission reads as "not
// allowed": a day that carries eaten kcal still shows its food, one without says to allow it.
const NOW = '2026-10-23T19:00:00'

interface Opts {
  /** Days back from 23 Oct that carry no food log. */
  noFood?: number[]
}

/** Seven days of energy ending 23 Oct (today: 2,140 eaten, 2,610 burned) and today's Fitbit workouts, written into IndexedDB, then a reload. */
async function seedEnergy(page: Page, opts: Opts = {}) {
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Settings', exact: true })).toBeVisible()
  await page.evaluate(async (noFood) => {
    const db = await new Promise<IDBDatabase>((ok, fail) => {
      const r = indexedDB.open('tracker')
      r.onsuccess = () => ok(r.result)
      r.onerror = () => fail(r.error)
    })
    const now = new Date().toISOString()
    const day = (back: number) => {
      const d = new Date(2026, 9, 23 - back, 12)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    }
    // Eaten and burned for today, then 1 to 6 days back.
    const eaten = [2140, 2310, 2380, 2090, 2900, 1880, 2200]
    const burned = [2610, 2830, 2560, 2540, 2680, 2660, 2720]
    const tx = db.transaction(['health_day', 'fitbit_workout'], 'readwrite')
    for (let i = 0; i < 7; i++) {
      const date = day(i)
      const food = !noFood.includes(i)
      tx.objectStore('health_day').put({
        id: crypto.randomUUID(), user_id: 'local', created_at: now, updated_at: now, deleted_at: null, synced_at: null,
        date, source: 'google_health', fetched_at: now,
        sleep_start: `${day(i + 1)}T23:00:00+01:00`, sleep_end: `${date}T07:00:00+01:00`,
        sleep_minutes_asleep: 430, sleep_minutes_awake: 40, sleep_minutes_in_period: 480,
        sleep_deep_minutes: 70, sleep_light_minutes: 260, sleep_rem_minutes: 100, sleep_awake_minutes: 40, sleep_efficiency_pct: 92,
        hrv_ms: 50, hrv_deep_ms: null, resting_hr: 55, breathing_rate: 14.5, spo2_pct: 97,
        skin_temp_c: 33.5, skin_temp_baseline_c: 33.5, skin_temp_sd_c: 0.2,
        zone_light_min: 300, zone_moderate_min: 30, zone_vigorous_min: 20, zone_peak_min: 5,
        steps: 9000, active_zone_minutes: 60, vo2_max: null, sleep_timeline: null,
        calories_total: burned[i], calories_active: burned[i]! - 1720,
        calories_in: food ? eaten[i] : null,
        protein_g: food ? 142 : null, carb_g: food ? 228 : null, fat_g: food ? 66 : null,
        meals: food ? { breakfast: 420, lunch: 780, dinner: 750, snacks: eaten[i]! - 1950 } : null,
        scale_weight_kg: null, body_fat_pct: null,
      })
    }
    const workout = (id: string, name: string, hidden: boolean, kcal: number | null, avgHr: number | null) => ({
      id, user_id: 'local', created_at: now, updated_at: now, deleted_at: null, synced_at: null,
      date: day(0), start_time: '2026-10-23T08:00:00+01:00', end_time: '2026-10-23T08:38:00+01:00',
      exercise_type: 'WALKING', name, active_min: 36, avg_hr: avgHr, kcal, steps: 4100, distance_m: 3000,
      zone_light_min: 20, zone_moderate_min: 16, zone_vigorous_min: 0, zone_peak_min: 0,
      hidden, source: 'google_health', fetched_at: now,
    })
    tx.objectStore('fitbit_workout').put(workout('11111111-1111-4111-8111-111111111111', 'Walk', false, 212, 118))
    tx.objectStore('fitbit_workout').put(workout('22222222-2222-4222-8222-222222222222', 'Hidden run', true, 500, 150))
    await new Promise((ok, fail) => { tx.oncomplete = ok; tx.onerror = fail })
    db.close()
  }, opts.noFood ?? [])
  await page.reload()
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(NOW))
})

test('Today lists the Fitbit walk and the Energy card, which opens the Energy screen', async ({ page }) => {
  await seedEnergy(page)
  const walk = page.getByRole('link', { name: /^Walk/ })
  await expect(walk).toHaveCount(1)
  await expect(walk).toContainText('Fitbit')
  await expect(walk).toContainText('38 min · 118 bpm avg · 212 kcal')
  await expect(walk).toHaveAttribute('href', '/workout/fitbit/11111111-1111-4111-8111-111111111111')
  await expect(page.getByText('Hidden run')).toHaveCount(0)

  const card = page.getByRole('link', { name: 'Energy: 2,140 eaten, 2,610 burned so far, 470 under' })
  await expect(card).toContainText('470')
  await expect(card).toContainText('under')
  await expect(card).toContainText('Burned so far today')
  expect((await card.boundingBox())!.height).toBeGreaterThanOrEqual(44)

  await card.click()
  await expect(page).toHaveURL(/\/health\/energy$/)
  await expect(page.getByRole('heading', { name: 'Energy', level: 1 })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Balance' })).toContainText('470')
  await expect(page.getByRole('region', { name: 'Balance' })).toContainText('kcal under what you burned so far')
  const sides = page.getByRole('region', { name: 'Eaten and burned' })
  await expect(sides).toContainText('2,140')
  await expect(sides).toContainText('2,610')
  await expect(sides).toContainText('Breakfast 420')
  // Resting 1,720; workouts are today's visible Fitbit workout only (212); the rest of active is other movement.
  await expect(sides).toContainText('Resting 1,720')
  await expect(sides).toContainText('Workouts 212')
  await expect(sides).toContainText('Other movement 678')
  const macros = page.getByRole('region', { name: 'Macros' })
  await expect(macros).toContainText('142')
  await expect(macros).toContainText('27% of kcal')
  await expect(page.getByRole('region', { name: 'Last 7 days' })).toContainText('Avg')
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page).toHaveURL(/\/$/)
})

test('tapping a bar in the week reads that day, replacing the history entry', async ({ page }) => {
  await seedEnergy(page)
  await page.goto('/health/energy')
  const week = page.getByRole('region', { name: 'Last 7 days' })
  const bars = week.getByRole('button')
  await expect(bars).toHaveCount(7)
  await expect(bars.last()).toHaveAttribute('aria-pressed', 'true')

  // Wed 21 Oct: 2,380 eaten against 2,560 burned.
  await week.getByRole('button', { name: /Wednesday.*21.*under/ }).click()
  await expect(page).toHaveURL(/\/health\/energy\?date=2026-10-21$/)
  await expect(week.getByRole('button', { name: /Wednesday.*21/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('region', { name: 'Balance' })).toContainText('180')
  await expect(page.getByRole('region', { name: 'Balance' })).not.toContainText('so far')
  // The week stays put.
  await expect(bars).toHaveCount(7)
  await expect(week.getByRole('button', { name: /Friday.*23/ })).toBeVisible()
  // The oldest day in the week reads too.
  await week.getByRole('button', { name: /Saturday.*17/ }).click()
  await expect(page).toHaveURL(/date=2026-10-17$/)
  // Back returns to Today in one step, as stepping replaces.
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page).toHaveURL(/\/$/)
})

test('without the food log allowed, Energy shows burned only and says how to allow it', async ({ page }) => {
  await seedEnergy(page, { noFood: [0, 3] })
  const card = page.getByRole('link', { name: 'Energy: 2,610 burned so far, food log not allowed yet' })
  await expect(card).toContainText('Burned 2,610 so far')
  await expect(card).toContainText('Allow your food log in Settings')
  await expect(card).not.toContainText('under')
  await card.click()
  await expect(page.getByRole('region', { name: 'Balance' })).toContainText('2,610')
  await expect(page.getByRole('region', { name: 'Balance' })).toContainText('kcal burned so far')
  await expect(page.getByRole('link', { name: 'Allow your food log in Settings' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Macros' })).toHaveCount(0)
  // The week bar for a day with no food is there to press but draws no bar.
  await expect(page.getByRole('button', { name: /Friday.*23.*no food logged/ })).toBeVisible()
})

test('a day with no energy data says so', async ({ page }) => {
  await seedEnergy(page)
  await page.goto('/health/energy?date=2026-10-05')
  await expect(page.getByText('No energy data for this day yet.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Last 7 days' })).toHaveCount(0)
})

test('with no energy data at all, Today shows no Energy card', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Weight' })).toBeVisible()
  await expect(page.getByRole('link', { name: /^Energy/ })).toHaveCount(0)
})
