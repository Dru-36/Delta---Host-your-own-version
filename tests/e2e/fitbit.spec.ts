import { expect, test, type Page } from '@playwright/test'

// Wednesday 28 Oct 2026, evening. The e2e build has no Supabase: everything comes from IndexedDB.
const NOW = '2026-10-28T19:00:00'

/** Writes rows straight into IndexedDB, then reloads so live queries pick them up. */
async function seed(page: Page, table: string, rows: Record<string, unknown>[]) {
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Settings', exact: true })).toBeVisible()
  await page.evaluate(
    async ([table, rows]) => {
      const db = await new Promise<IDBDatabase>((ok, fail) => {
        const r = indexedDB.open('tracker')
        r.onsuccess = () => ok(r.result)
        r.onerror = () => fail(r.error)
      })
      const now = new Date().toISOString()
      const tx = db.transaction(table as string, 'readwrite')
      for (const row of rows as Record<string, unknown>[])
        tx.objectStore(table as string).put({ id: crypto.randomUUID(), user_id: 'local', created_at: now, updated_at: now, deleted_at: null, synced_at: null, ...row })
      await new Promise((ok, fail) => { tx.oncomplete = ok; tx.onerror = fail })
      db.close()
    },
    [table, rows] as const,
  )
  await page.reload()
}

/** "2026-10-28T07:10:00+01:00"-style local time, in whatever offset this browser has. */
const local = (hh: number, mm: number, day = 28) => {
  const d = new Date(2026, 9, day, hh, mm)
  const off = -d.getTimezoneOffset()
  const p = (n: number) => String(Math.abs(n)).padStart(2, '0')
  return `2026-10-${p(day)}T${p(hh)}:${p(mm)}:00${off < 0 ? '-' : '+'}${p(Math.floor(Math.abs(off) / 60))}:${p(Math.abs(off) % 60)}`
}

const walk = (over: Record<string, unknown> = {}) => ({
  id: 'walk-1', date: '2026-10-28', start_time: local(7, 10), end_time: local(7, 48), exercise_type: 'WALKING', name: 'Walk',
  active_min: 38, avg_hr: 118, kcal: 212, steps: 4820, distance_m: 3600,
  zone_light_min: 14, zone_moderate_min: 18, zone_vigorous_min: 6, zone_peak_min: 0,
  hidden: false, source: 'google_health', fetched_at: new Date().toISOString(), ...over,
})

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(NOW))
})

test('History lists a Fitbit-only walk and opens its numbers', async ({ page }) => {
  await seed(page, 'fitbit_workout', [walk()])
  await page.goto('/workout/history')
  await expect(page.getByRole('heading', { name: /This week · 1 workout$/ })).toBeVisible()
  // One line per workout: the day, the name and one figure; calories and heart rate are on its own screen.
  const row = page.getByRole('link', { name: /Walk.*Fitbit/ })
  await expect(row).toContainText('Fitbit · 38 min')
  await row.click()
  await expect(page).toHaveURL(/\/workout\/fitbit\/walk-1$/)
  await expect(page.getByRole('heading', { name: 'Walk', level: 1 })).toBeVisible()
  await expect(page.getByText('Wednesday 28 October · 07:10')).toBeVisible()
  await expect(page.getByText('Recorded by your Fitbit · counts toward your streak')).toBeVisible()
  const totals = page.getByRole('region', { name: 'Totals' })
  await expect(totals).toContainText('38 min')
  await expect(totals).toContainText('118 bpm')
  await expect(totals).toContainText('212 kcal')
  await expect(totals).toContainText('4,820')
  await expect(totals).toContainText('About 3.6 km')
  const zones = page.getByRole('region', { name: 'Heart-rate zones' })
  await expect(zones).toContainText('24 zone minutes')
  await expect(zones).toContainText('Moderate18m')
})

test('a Fitbit walk under 20 minutes says it does not count toward the streak', async ({ page }) => {
  await seed(page, 'fitbit_workout', [walk({ active_min: 12, end_time: local(7, 22) })])
  await page.goto('/workout/fitbit/walk-1')
  await expect(page.getByText(/doesn’t count toward your streak/)).toBeVisible()
})

test('Hide removes the walk from History and Undo brings it back', async ({ page }) => {
  await seed(page, 'fitbit_workout', [walk()])
  await page.goto('/workout/history')
  await page.getByRole('link', { name: /Walk.*Fitbit/ }).click()
  await page.getByRole('button', { name: 'Hide from Delta' }).click()
  await expect(page).toHaveURL(/\/workout\/history$/)
  await expect(page.getByRole('status')).toContainText('Workout hidden')
  await expect(page.getByRole('link', { name: /Walk.*Fitbit/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('link', { name: /Walk.*Fitbit/ })).toBeVisible()
  // A hidden one opened by link is a plain message.
  await page.goto('/workout/fitbit/does-not-exist')
  await expect(page.getByText(/isn’t in Delta’s history/)).toBeVisible()
})

test('a session that overlaps a Fitbit workout shows its card and History lists it once', async ({ page }) => {
  await seed(page, 'workout_session', [
    { id: 'sess-1', routine_id: null, started_at: new Date(2026, 9, 28, 7, 12).toISOString(), finished_at: new Date(2026, 9, 28, 7, 50).toISOString(), note: null },
  ])
  await seed(page, 'fitbit_workout', [walk()])
  await page.goto('/workout/history')
  await expect(page.getByRole('heading', { name: /This week · 1 workout$/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /Fitbit/ })).toHaveCount(0)
  await expect(page.locator('a[href="/workout/history/sess-1"]')).toBeVisible()
  await page.locator('a[href="/workout/history/sess-1"]').click()
  const card = page.getByRole('region', { name: 'From your Fitbit' })
  await expect(card).toContainText('118')
  await expect(card).toContainText('212')
  await expect(card).toContainText('Matched to this workout by time.')
  // The Fitbit workout's own screen points back at the session.
  await page.goto('/workout/fitbit/walk-1')
  await expect(page.getByRole('link', { name: /Part of your Workout workout/ })).toBeVisible()
})

test('Pulse Age marks an estimated VO₂ max', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Settings', exact: true })).toBeVisible()
  await seed(page, 'profile', [
    { id: '2382766e-5a1e-590d-b021-b75ea3066103', sex: 'male', date_of_birth: '1988-06-01', height_cm: 180, activity_level: null, theme: 'dark', target_mode: 'adaptive', macro_override: null, last_check_in: null, goal: 'maintain', goal_rate_pct: null },
  ])
  const days = Array.from({ length: 60 }, (_, i) => {
    const d = new Date(2026, 9, 28 - i, 12)
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const prev = new Date(2026, 9, 27 - i, 12)
    const pd = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}-${String(prev.getDate()).padStart(2, '0')}`
    return {
      date, source: 'google_health', fetched_at: new Date().toISOString(),
      sleep_start: `${pd}T23:00:00+00:00`, sleep_end: `${date}T07:00:00+00:00`, sleep_minutes_asleep: 430, sleep_minutes_awake: 40, sleep_minutes_in_period: 480,
      sleep_deep_minutes: 70, sleep_light_minutes: 260, sleep_rem_minutes: 100, sleep_awake_minutes: 40, sleep_efficiency_pct: 92,
      hrv_ms: 50, hrv_deep_ms: null, resting_hr: 55, breathing_rate: 14.5, spo2_pct: 97, skin_temp_c: 33.5, skin_temp_baseline_c: 33.5, skin_temp_sd_c: 0.2,
      zone_light_min: 300, zone_moderate_min: 30, zone_vigorous_min: 20, zone_peak_min: 5, steps: 9000, active_zone_minutes: 60, vo2_max: null, sleep_timeline: null,
    }
  })
  await seed(page, 'health_day', days)
  await page.goto('/health/age')
  const drivers = page.getByRole('region', { name: 'What moves it' })
  await expect(drivers).toContainText('VO₂ max')
  await expect(drivers).toContainText('ESTIMATE')
  await expect(drivers).toContainText(/\d+ ml\/kg\/min · from your resting heart rate/)
  await expect(drivers).toContainText('Resting heart rate')
  await expect(page.getByText(/Your Air has no GPS/)).toBeVisible()
  await expect(page.getByText('Needs a VO₂ max')).toHaveCount(0)
})

test('a scale reading is labelled and cannot be edited or removed', async ({ page }) => {
  await seed(page, 'health_day', [
    { date: '2026-10-28', source: 'google_health', fetched_at: new Date().toISOString(), scale_weight_kg: 81, body_fat_pct: 18.4 },
  ])
  await seed(page, 'day_log', [{ date: '2026-10-26', weight_kg: 81.3, food_complete: false, rest_day: false }])
  await page.goto('/body/weight')
  await expect(page.getByText('from your scale · 18.4% fat')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Edit (28 Oct|Oct 28)$/ })).toHaveCount(0)
  // The one typed here keeps its Edit.
  await expect(page.getByRole('button', { name: /^Edit (26 Oct|Oct 26)$/ })).toBeVisible()
})
