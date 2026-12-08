import { expect, test, type Page } from '@playwright/test'

// Friday 23 Oct 2026. The e2e build has no Supabase, so Today's dials come from stored rows.
const NOW = '2026-10-23T19:00:00'

/**
 * `n` nights ending `endBack` days before 23 Oct, written straight into IndexedDB, then a reload.
 * With `vo2`, every tenth night carries that VO₂ max; with `timeline`, every night carries the
 * same stretch-by-stretch timeline (23:00 to 06:50, matching its stage minutes).
 */
async function seedHealth(page: Page, n: number, endBack = 0, vo2: number | null = null, timeline = false, restingHr = true) {
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Settings', exact: true })).toBeVisible()
  await page.evaluate(async ([n, endBack, vo2, timeline, restingHr]) => {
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
    const tx = db.transaction('health_day', 'readwrite')
    for (let i = n - 1 + endBack; i >= endBack; i--) {
      const date = day(i)
      const prev = day(i + 1)
      const w = Math.sin(i * 2.4)
      tx.objectStore('health_day').put({
        id: crypto.randomUUID(), user_id: 'local', created_at: now, updated_at: now, deleted_at: null, synced_at: null,
        date, source: 'google_health', fetched_at: now,
        sleep_start: `${prev}T23:00:00+01:00`, sleep_end: `${date}T07:00:00+01:00`,
        sleep_minutes_asleep: 430 + Math.round(w * 20), sleep_minutes_awake: 40, sleep_minutes_in_period: 480,
        sleep_deep_minutes: 70, sleep_light_minutes: 260, sleep_rem_minutes: 100, sleep_awake_minutes: 40, sleep_efficiency_pct: 92,
        hrv_ms: 50 + w * 3, hrv_deep_ms: null, resting_hr: restingHr ? 55 + Math.round(w) : null, breathing_rate: 14.5 + w * 0.2, spo2_pct: 97,
        skin_temp_c: 33.5, skin_temp_baseline_c: 33.5, skin_temp_sd_c: 0.2,
        zone_light_min: 300, zone_moderate_min: 30, zone_vigorous_min: 20, zone_peak_min: 5,
        steps: 9000, active_zone_minutes: 60, vo2_max: vo2 != null && i % 10 === 0 ? vo2 : null,
        sleep_timeline: timeline
          ? {
              v: 1,
              stages: [
                [0, 12, 'w'], [12, 30, 'l'], [42, 40, 'd'], [82, 20, 'l'], [102, 25, 'r'], [127, 3, 'w'], [130, 60, 'l'], [190, 30, 'd'],
                [220, 30, 'l'], [250, 25, 'r'], [275, 4, 'w'], [279, 70, 'l'], [349, 25, 'r'], [374, 50, 'l'], [424, 25, 'r'], [449, 21, 'w'],
              ],
              stirs: [[60, 1], [300, 1.5]],
              out: [[276, 3]],
              fallAsleepMin: null,
            }
          : null,
      })
    }
    await new Promise((ok, fail) => { tx.oncomplete = ok; tx.onerror = fail })
    db.close()
  }, [n, endBack, vo2, timeline, restingHr] as const)
  await page.reload()
}

/** A profile with sex and date of birth (38 on 23 Oct 2026), written into IndexedDB. Call before seedHealth, which reloads. */
async function seedProfile(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Settings', exact: true })).toBeVisible()
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok, fail) => {
      const r = indexedDB.open('tracker')
      r.onsuccess = () => ok(r.result)
      r.onerror = () => fail(r.error)
    })
    const now = new Date().toISOString()
    const tx = db.transaction('profile', 'readwrite')
    // PROFILE_ID from src/features/body/ops.ts.
    tx.objectStore('profile').put({
      id: '2382766e-5a1e-590d-b021-b75ea3066103', user_id: 'local', created_at: now, updated_at: now, deleted_at: null, synced_at: null,
      sex: 'male', date_of_birth: '1988-06-01', height_cm: 180, activity_level: null, theme: 'dark',
      target_mode: 'adaptive', macro_override: null, last_check_in: null, goal: 'maintain', goal_rate_pct: null,
    })
    await new Promise((ok, fail) => { tx.oncomplete = ok; tx.onerror = fail })
    db.close()
  })
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(NOW))
})

test('without health data Today offers to connect and shows no dials', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Connect Fitbit for sleep and recovery' })).toBeVisible()
  await expect(page.getByRole('link', { name: /^Recovery/ })).toHaveCount(0)
})

test('Today shows three dials with spoken values; Recovery opens its drivers', async ({ page }) => {
  await seedHealth(page, 30)
  await expect(page.getByRole('link', { name: /^Sleep \d+ percent$/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /^Strain [\d.]+ of 21, target \d+ to \d+$/ })).toBeVisible()
  const recovery = page.getByRole('link', { name: /^Recovery \d+ percent, (red|yellow|green)$/ })
  await expect(recovery).toBeVisible()
  expect((await recovery.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await expect(page.getByRole('link', { name: /Health Monitor/ })).toContainText('in range')

  await recovery.click()
  await expect(page).toHaveURL(/\/health\/recovery$/)
  await expect(page.getByRole('heading', { name: 'Recovery', level: 1 })).toBeVisible()
  await expect(page.getByRole('region', { name: 'What moved it' }).getByText('Heart rate variability')).toBeVisible()
  await expect(page.getByRole('link', { name: /Health Monitor/ })).toContainText('in range')
  await expect(page.getByRole('heading', { name: 'Recovery, 30 days' })).toBeVisible()
  await expect(page.getByText(/^Avg \d+%$/)).toBeVisible()
})

test('a health screen steps back through days and never past today', async ({ page }) => {
  await seedHealth(page, 30)
  await page.getByRole('link', { name: /^Sleep \d+ percent$/ }).click()
  await expect(page.getByRole('button', { name: 'Next day' })).toBeDisabled()
  await page.getByRole('button', { name: 'Previous day' }).click()
  await expect(page).toHaveURL(/\/health\/sleep\?date=2026-10-22$/)
  await expect(page.getByLabel('Day').getByText('Thu 22 Oct')).toBeVisible()
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(page).toHaveURL(/\/health\/sleep$/)
  await expect(page.getByLabel('Day').getByText('Today', { exact: true })).toBeVisible()
  // Back still returns to Today, since stepping replaces the entry.
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page).toHaveURL(/\/$/)
})

test('Sleep, Strain and Health Monitor detail screens read', async ({ page }) => {
  await seedHealth(page, 30)
  await page.getByRole('link', { name: /^Sleep \d+ percent$/ }).click()
  await expect(page.getByRole('region', { name: 'Coach' }).getByText(/Bed by \d\d:\d\d/).first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'Sleep factors' }).getByText('Efficiency')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Sleep factors' }).getByRole('img', { name: /Low|Sufficient|Optimal/ }).first()).toBeVisible()
  // Nights synced before timelines existed simply have no timeline card.
  await expect(page.getByRole('slider', { name: 'Scrub through the night' })).toHaveCount(0)
  await page.goBack()
  await page.getByRole('link', { name: /^Strain / }).click()
  await expect(page.getByRole('region', { name: 'Time in heart-rate zones' }).getByText('Steps')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Coach' }).getByText(/Aim for|Target reached/)).toBeVisible()
  await page.goBack()
  await page.getByRole('link', { name: /Health Monitor/ }).click()
  await expect(page.getByRole('heading', { name: 'Health Monitor', level: 1 })).toBeVisible()
  await expect(page.getByText('30-day baseline').first()).toBeVisible()
})

test('Sleep shows the night stretch by stretch: scrub it, step it by key, light up a stage', async ({ page }) => {
  await seedHealth(page, 30, 0, null, true)
  await page.getByRole('link', { name: /^Sleep \d+ percent$/ }).click()
  await expect(page.getByRole('heading', { name: 'The night' })).toBeVisible()
  await expect(page.getByText('A typical night for you.')).toBeVisible()
  await expect(page.getByText('23:00 – 06:50')).toBeVisible()

  await page.getByText('More detail').click()
  const facts = page.locator('details')
  await expect(facts.getByText('12 min', { exact: true })).toBeVisible()
  await expect(facts.getByText('Usual 12 min')).toBeVisible()
  await expect(facts.getByText('Plus 2 brief stirs')).toBeVisible()
  await expect(facts.getByText('Usual 4')).toBeVisible()
  await expect(page.getByText('Once, at 03:36')).toBeVisible()

  // Keyboard: each arrow steps one stretch and says where it is.
  const slider = page.getByRole('slider', { name: 'Scrub through the night' })
  await slider.focus()
  await page.keyboard.press('ArrowRight')
  await expect(slider).toHaveAttribute('aria-valuetext', '23:06, Awake, in a 12-minute stretch')
  await page.keyboard.press('ArrowRight')
  await expect(slider).toHaveAttribute('aria-valuetext', '23:27, Light, in a 30-minute stretch')
  await page.keyboard.press('Escape')

  // Press and drag: the header reads the stage under the finger; letting go restores it. A sideways
  // drag here scrubs rather than changing the day.
  const box = (await slider.boundingBox())!
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + box.width * (60 / 470), y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * (200 / 470), y, { steps: 5 })
  await expect(page.getByText('30-min stretch')).toBeVisible()
  await expect(slider).toHaveAttribute('aria-valuetext', '02:20, Deep, in a 30-minute stretch')
  await page.mouse.up()
  await page.mouse.move(0, 0)
  await expect(page.getByRole('heading', { name: 'The night' })).toBeVisible()
  await expect(page).toHaveURL(/\/health\/sleep$/)

  // A stage row lights that stage up in the night; tapping again clears it.
  const deep = page.getByRole('button', { name: /^Deep: 1 h 10 min/ })
  await deep.click()
  await expect(deep).toHaveAttribute('aria-pressed', 'true')
  await deep.click()
  await expect(deep).toHaveAttribute('aria-pressed', 'false')

  await page.getByRole('region', { name: 'The night' }).getByRole('button', { name: 'Table' }).click()
  await expect(page.getByRole('table', { name: 'The night, stretch by stretch' }).getByRole('row')).toHaveCount(16)
})

test('Recovery calibrates until seven nights', async ({ page }) => {
  await seedHealth(page, 4)
  await expect(page.getByRole('link', { name: /^Recovery calibrating, \d of 7 nights$/ })).toBeVisible()
  await page.getByRole('link', { name: /^Recovery calibrating/ }).click()
  await expect(page.getByText('Wear your Fitbit to sleep tonight.')).toBeVisible()
})

test('Progress › Health draws the trend charts and explains VO₂ max', async ({ page }) => {
  await seedHealth(page, 30)
  await page.getByRole('link', { name: 'Progress' }).click()
  await page.getByRole('tab', { name: 'Health' }).click()
  for (const t of ['Recovery', 'Sleep performance', 'Strain', 'HRV', 'Resting heart rate', 'Steps'])
    await expect(page.getByRole('heading', { name: t, exact: true })).toBeVisible()
  await expect(page.locator('svg.recharts-surface').first()).toBeVisible()
  await expect(page.getByText(/outdoor runs or walks with GPS/).first()).toBeVisible()
})

test('Stale data says when Fitbit last sent anything, and a future day shows no dials', async ({ page }) => {
  await seedHealth(page, 10, 3)
  await expect(page.getByRole('link', { name: 'Fitbit data last came in 3 days ago. Check Google Health in Settings.' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Sleep, no data' })).toBeVisible()
  await page.getByRole('button', { name: /^S, (24 Oct|Oct 24)/ }).click()
  await expect(page.getByText('That day has not happened yet.')).toBeVisible()
  await expect(page.getByRole('link', { name: /^Sleep/ })).toHaveCount(0)
})

test('A vital with a reading but no range yet says so, not "No reading"', async ({ page }) => {
  await seedHealth(page, 2)
  await page.getByRole('link', { name: /Health Monitor/ }).click()
  await expect(page.getByText('No range yet').first()).toBeVisible()
  await expect(page.getByText('No reading')).toHaveCount(0)
})

test('Pulse Age opens from Progress › Health with its week, pace and drivers', async ({ page }) => {
  await seedProfile(page)
  await seedHealth(page, 90, 0, 46)
  await page.getByRole('link', { name: 'Progress' }).click()
  await page.getByRole('tab', { name: 'Health' }).click()
  await page.getByRole('link', { name: /Pulse Age/ }).click()
  await expect(page).toHaveURL(/\/health\/age$/)
  await expect(page.getByRole('heading', { name: 'Pulse Age', level: 1 })).toBeVisible()
  // The newest week is the last one that has ended: Monday 12 to Sunday 18 October.
  await expect(page.getByText('12 – 18 Oct')).toBeVisible()
  await expect(page.getByText('Next update Monday')).toBeVisible()
  await expect(page.getByRole('img', { name: /^Pulse Age \d+\.\d, (\d+\.\d years? (younger|older) than your age|about your age) of 38$/ })).toBeVisible()
  await expect(page.getByText(/^(\d+\.\d years? (younger|older)|About your age)$/)).toBeVisible()
  await expect(page.getByRole('img', { name: /^Pace of aging / })).toBeVisible()
  await expect(page.getByRole('region', { name: 'What moves it' })).toContainText('VO₂ max')

  await expect(page.getByRole('button', { name: 'Next week' })).toBeDisabled()
  await page.getByRole('button', { name: 'Previous week' }).click()
  await expect(page).toHaveURL(/\/health\/age\?week=2026-10-05$/)
  await expect(page.getByText('5 – 11 Oct')).toBeVisible()
  await page.getByRole('button', { name: 'Next week' }).click()
  await expect(page).toHaveURL(/\/health\/age$/)

  await page.getByRole('button', { name: 'How Pulse Age works' }).click()
  await expect(page.getByRole('dialog', { name: 'About Pulse Age' })).toContainText('not a medical test')
})

test('Pulse Age without a VO₂ max or a resting heart rate says how to get one and still lists what it can', async ({ page }) => {
  await seedProfile(page)
  await seedHealth(page, 60, 0, null, false, false)
  await page.goto('/health/age')
  await expect(page.getByRole('img', { name: 'Pulse Age not available yet' })).toBeVisible()
  await expect(page.getByText('Needs a VO₂ max')).toBeVisible()
  await expect(page.getByText(/outdoor runs or walks with GPS/)).toBeVisible()
  await expect(page.getByRole('region', { name: 'What moves it' })).toContainText('Steps')
})

test('Pulse Age calibrates until 30 days of signals', async ({ page }) => {
  await seedProfile(page)
  await seedHealth(page, 25, 0, 46)
  await page.goto('/health/age')
  await expect(page.getByText('Still calibrating')).toBeVisible()
  await expect(page.getByText(/Pulse Age uses 30 days of your signals, and you have \d+\./)).toBeVisible()
})
