import { expect, test, type Page } from '@playwright/test'

// Text-fit guard: worst-case real data (the longest routine and exercise names, a 1 h 04 min
// session over 10 t, 28 days of Fitbit data) on the screens that once overflowed. Fails if any
// text spills out of its card, box or button, or off the screen. Sideways chip rails are exempt.
const NOW = '2026-10-23T19:30:00'

async function seed(page: Page) {
  await page.goto('/')
  await page.waitForTimeout(800)
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok) => {
      const r = indexedDB.open('tracker')
      r.onsuccess = () => ok(r.result)
    })
    const all = <T,>(store: string) =>
      new Promise<T[]>((ok) => {
        const q = db.transaction(store).objectStore(store).getAll()
        q.onsuccess = () => ok(q.result as T[])
      })
    const exercises = await all<{ id: string; name: string }>('exercise')
    const find = (n: string) => exercises.find((e) => e.name === n)!.id
    const long = find('Lying Close-Grip Barbell Triceps Extension Behind The Head')
    const bench = find('Bench Press (Barbell)')
    const legs = exercises.find((e) => /^Leg Press/.test(e.name))!.id
    const now = new Date().toISOString()
    const base = { user_id: 'local', created_at: now, updated_at: now, deleted_at: null, synced_at: null }
    const f = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
    const tx = db.transaction(['routine', 'routine_exercise', 'workout_session', 'session_exercise', 'session_set', 'health_day', 'day_log', 'body_measurement'], 'readwrite')
    const put = (s: string, v: object) => tx.objectStore(s).put({ ...base, ...v })
    const routine = crypto.randomUUID()
    put('routine', { id: routine, name: 'Upper Body Hypertrophy A', weekdays: [1, 4], sort_order: 0, archived: false })
    ;[long, bench, legs].forEach((ex, i) =>
      put('routine_exercise', { id: crypto.randomUUID(), routine_id: routine, exercise_id: ex, sort_order: i, superset_group: null, progression: null,
        planned_sets: [0, 1, 2, 3].map(() => ({ set_type: 'normal', target_reps_min: 8, target_reps_max: 12, target_kg: null })) }))
    const sessions: string[] = []
    // Last week lighter, today heavier (records), 1 h 04 min, over 10,000 kg.
    for (const [daysBack, add] of [[7, 0], [0, 7.5]] as const) {
      const start = new Date(2026, 9, 23 - daysBack, 18, 0)
      const s = crypto.randomUUID()
      sessions.push(s)
      put('workout_session', { id: s, routine_id: routine, started_at: start.toISOString(), finished_at: new Date(start.getTime() + 64 * 60000).toISOString(), note: 'Felt strong today; elbow a little sore on the last set of extensions, so kept the weight.' })
      ;[[long, 32.5], [bench, 102.5], [legs, 230]].forEach(([ex, kg], i) => {
        const se = crypto.randomUUID()
        put('session_exercise', { id: se, session_id: s, exercise_id: ex, sort_order: i, superset_group: null, note: null })
        for (let n = 1; n <= 4; n++)
          put('session_set', { id: crypto.randomUUID(), session_exercise_id: se, set_number: n, set_type: 'normal', weight_kg: (kg as number) + add, reps: 12, duration_seconds: null, distance_km: null, completed_at: new Date(start.getTime() + (i * 4 + n) * 60000).toISOString(), rir: 2 })
      })
    }
    for (let i = 27; i >= 0; i--) {
      const d = new Date(2026, 9, 23 - i, 12)
      const p = new Date(2026, 9, 22 - i, 12)
      const w = Math.sin(i * 2.4)
      put('health_day', { id: crypto.randomUUID(), date: f(d), source: 'google_health', fetched_at: now,
        sleep_start: `${f(p)}T23:30:00+05:30`, sleep_end: `${f(d)}T06:30:00+05:30`, sleep_minutes_asleep: 390 + Math.round(w * 30), sleep_minutes_awake: 30, sleep_minutes_in_period: 420,
        sleep_deep_minutes: 60, sleep_light_minutes: 240, sleep_rem_minutes: 90, sleep_awake_minutes: 30, sleep_efficiency_pct: 92, sleep_timeline: null,
        hrv_ms: 50 + w * 3, hrv_deep_ms: null, resting_hr: 55 + Math.round(w), breathing_rate: 14.5, spo2_pct: 97, skin_temp_c: 33.5, skin_temp_baseline_c: 33.5, skin_temp_sd_c: 0.2,
        zone_light_min: 300, zone_moderate_min: 30, zone_vigorous_min: 20, zone_peak_min: 5, steps: Math.round(11000 + w * 3000), active_zone_minutes: 35, vo2_max: 44.6,
        calories_total: 2850, calories_active: 950, calories_in: 2410, protein_g: 168, carb_g: 240, fat_g: 80, meals: { breakfast: 520, lunch: 860, dinner: 780, snacks: 250 },
        scale_weight_kg: null, body_fat_pct: i === 0 ? 18.2 : i === 27 ? 18.6 : null })
      put('day_log', { id: crypto.randomUUID(), date: f(d), weight_kg: 102.4 - (27 - i) * 0.05, food_complete: false, rest_day: false })
      if (i % 7 === 0)
        for (const site of ['waist', 'chest', 'arm_left', 'thigh_right']) put('body_measurement', { id: crypto.randomUUID(), date: f(d), site, cm: 101.5 - i * 0.1 })
    }
    await new Promise((ok) => (tx.oncomplete = ok))
    db.close()
    return { sessions, routine, long }
  })
}

const detect = () => {
  const out: { kind: string; text: string; tag: string; cls: string; px: number }[] = []
  const vw = document.documentElement.clientWidth
  const label = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 70)
  const boxOf = (el: Element) => {
    for (let a = el.parentElement; a; a = a.parentElement) {
      const cs = getComputedStyle(a)
      if (cs.borderTopLeftRadius !== '0px' || cs.borderLeftWidth !== '0px' || cs.overflowX !== 'visible') return a
    }
    return document.body
  }
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('[aria-hidden="true"]') || el.closest('svg') || el.closest('.overflow-x-auto') || el.classList.contains('sr-only')) continue
    const r = el.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) continue
    const text = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())
    if (!text) continue
    const base = { text: label(el), tag: el.tagName.toLowerCase(), cls: (el.getAttribute('class') ?? '').slice(0, 90) }
    if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) out.push({ kind: 'cut off (…)', ...base, px: el.scrollWidth - el.clientWidth })
    else if (cs.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1) out.push({ kind: 'clipped', ...base, px: el.scrollWidth - el.clientWidth })
    const box = boxOf(el)
    const br = box.getBoundingClientRect()
    const bcs = getComputedStyle(box)
    const right = br.right - parseFloat(bcs.borderRightWidth)
    const left = br.left + parseFloat(bcs.borderLeftWidth)
    if (r.right > right + 1 || r.left < left - 1) out.push({ kind: 'spills out of its box', ...base, px: Math.round(Math.max(r.right - right, left - r.left)) })
    if (r.right > vw + 1) out.push({ kind: 'off screen', ...base, px: Math.round(r.right - vw) })
    // A figure or number that wrapped onto a second line.
    const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2
    if (/figure|display|large-title|tabular|font-data/.test(base.cls) && r.height > lh * 1.6 && base.text.length < 24) out.push({ kind: 'figure wraps', ...base, px: Math.round(r.height) })
  }
  return { out, pageScroll: document.documentElement.scrollWidth > vw }
}

for (const [name, path] of [
  ['finish summary', 'summary'],
  ['session detail', 'detail'],
  ['history', '/workout/history'],
  ['workout tab', '/workout'],
  ['today', '/'],
  ['sleep', '/health/sleep'],
  ['edit workout', 'edit'],
] as const) {
  test(`${name}: no text spills out of its box`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(NOW))
    const { sessions } = await seed(page)
    const id = sessions[1]
    await page.goto(path === 'summary' ? `/workout/history/${id}/summary` : path === 'detail' ? `/workout/history/${id}` : path === 'edit' ? `/workout/history/${id}/edit` : path)
    await page.waitForTimeout(1000)
    const { out, pageScroll } = await page.evaluate(detect)
    expect(pageScroll, 'the page scrolls sideways').toBe(false)
    const spills = out.filter((o) => o.kind === 'spills out of its box' || o.kind === 'off screen').map((o) => `${o.kind} by ${o.px}px: "${o.text}"`)
    expect(spills).toEqual([])
  })
}
