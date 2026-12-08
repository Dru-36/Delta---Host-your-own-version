import { expect, test, type Page } from '@playwright/test'

// Friday 23 Oct 2026.
const EVENING = '2026-10-23T19:00:00'
const MORNING = '2026-10-23T09:00:00'

/** `n` nights ending `endBack` days before 23 Oct, written straight into IndexedDB, then a reload. */
async function seedHealth(page: Page, n: number, endBack = 0) {
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Settings', exact: true })).toBeVisible()
  await page.evaluate(async ([n, endBack]) => {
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
        hrv_ms: 50 + w * 3, hrv_deep_ms: null, resting_hr: 55 + Math.round(w), breathing_rate: 14.5 + w * 0.2, spo2_pct: 97,
        skin_temp_c: 33.5, skin_temp_baseline_c: 33.5, skin_temp_sd_c: 0.2,
        zone_light_min: 300, zone_moderate_min: 30, zone_vigorous_min: 20, zone_peak_min: 5,
        steps: 9000, active_zone_minutes: 60, vo2_max: null,
      })
    }
    await new Promise((ok, fail) => { tx.oncomplete = ok; tx.onerror = fail })
    db.close()
  }, [n, endBack])
  await page.reload()
}

test('the day pager steps back a day and cannot go past today', async ({ page }) => {
  await page.clock.setFixedTime(new Date(EVENING))
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1, name: /Friday/ })).toBeAttached()
  const header = page.locator('header')
  await expect(header).toContainText('Today')
  await expect(page.getByRole('button', { name: 'Next day' })).toBeDisabled()
  await page.getByRole('button', { name: 'Previous day' }).click()
  await expect(header).toContainText('Thursday')
  await expect(header).toContainText('22 October')
  await expect(page.getByRole('heading', { level: 1, name: /Thursday/ })).toBeAttached()
  await expect(page.getByRole('button', { name: 'Next day' })).toBeEnabled()
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(header).toContainText('Today')
  await expect(page.getByRole('button', { name: 'Next day' })).toBeDisabled()
})

test('the evening insight is the plan for the night, and dismissing it lasts through a reload', async ({ page }) => {
  await page.clock.setFixedTime(new Date(EVENING))
  await seedHealth(page, 30)
  const card = page.getByRole('region', { name: 'Tonight' })
  await expect(card).toContainText(/In bed by \d\d:\d\d to (wake recovered|pay back some of this week’s sleep debt)\./)
  await expect(card).toContainText('Sleep debt')
  await expect(card).toContainText(/\d\d:\d\d for 85%/)
  await expect(card.getByRole('link', { name: /^Sleep/i })).toBeVisible()
  await card.getByRole('button', { name: 'Dismiss' }).click()
  await expect(card).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('link', { name: /^Sleep \d+ percent$/ })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Tonight' })).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('tracker:insight-dismissed:2026-10-23'))).toBe('1')
})

test('before 18:00 the insight is the coach line for the day and links to Strain', async ({ page }) => {
  await page.clock.setFixedTime(new Date(MORNING))
  await seedHealth(page, 30)
  const card = page.getByRole('region', { name: 'Today’s advice' })
  await expect(card.getByRole('link', { name: /Strain/i })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Tonight' })).toHaveCount(0)
})

test('the Activity card shows steps against the goal and your usual, and the week’s Zone minutes', async ({ page }) => {
  await page.clock.setFixedTime(new Date(MORNING))
  await seedHealth(page, 14)
  // Every seeded day has 9,000 steps and 60 Zone minutes; Monday 19 to Friday 23 Oct is five days.
  const activity = page.getByRole('region', { name: /^Steps: 9,000 so far, goal 10,000\. usual 9,000 a day\. Active Zone Minutes: 300 of 150 this week$/ })
  await expect(activity).toBeVisible()
  await expect(activity).toContainText('90% of 10,000 · usual 9,000')
  await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible()
})
