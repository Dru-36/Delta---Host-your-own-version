# Implementation plan: Hevy parity, daily streak and Fitbit recovery

Oct 26, 2026 · Kept as a record of how Delta was designed; personal details removed.

## Summary

Protocol becomes the personal version of Hevy, plus two things Hevy doesn't do for you: a daily streak that respects rest, and your Fitbit recovery data next to your training. Protocol already covers most of Hevy (library, routines, live logging with last time's values, set types, supersets, rest timer, plates, warm-ups, PRs, charts, history). This plan fills the gaps you chose and adds the two new pieces.

Five milestones, each shipped and used before the next starts:

| # | Milestone | What you get | Your part |
| --- | --- | --- | --- |
| 1 | Daily streak | A run of days that counts training, planned rest and a few freezes | Apply one SQL migration |
| 2 | Finish summary | A screen after Finish: time, volume, PRs, change since last time, muscles worked | Nothing |
| 3 | Recovery, Sleep and Strain | WHOOP-style dials on Today, plus Health Monitor, Fitness level and Pulse Age; all free-tier | Google Cloud set-up, one SQL migration |
| 4 | Body measurements | Waist, chest, arms and more, with charts | Apply one SQL migration |
| 5 | Muscle heat map | A body diagram shaded by working sets, on Progress and the finish summary | Nothing |

Milestones 1–3 are shipped.

**Out of scope:** reminders and notifications (you said no), Hevy's social feed, coaching, routine marketplace and paid AI features, and Fitbit's own Sleep Score and Readiness Score (not available from Google's API, see milestone 3).

## Decisions this plan rests on

These change the PRD; the PRD gets updated when each milestone ships.

1. **The streak is daily, and planned rest counts.** It replaces the current weekly streak line on Today.
2. **Fitbit data comes through Google's new Health API, not the Fitbit Web API.** The Fitbit Web API stops working around 30 October to 2 November 2026. Its replacement is the Google Health API (`health.googleapis.com/v4`), which uses Google sign-in.
3. **The Worker becomes a small server for Fitbit.** The PRD says there is no custom server; the AI meal endpoint already bent that. The Worker will hold your Google login and fetch health data. Everything else stays local-first.
4. **The app pulls health data when you open it, rather than the server pushing it on a schedule.** The app asks the Worker for any missing days, then writes them locally. They sync to Supabase like any other row. This needs no scheduled job, and no Supabase admin key on the Worker.
5. **Readiness is Protocol's own score.** It is computed from your HRV, resting heart rate and sleep against your own 30-day baseline, and labelled "Readiness", never presented as Fitbit's.
6. **As now, scores and series are computed, never stored.** This covers the streak, freezes, readiness and summary figures. Only what you enter and what Fitbit measures is stored.

## Milestone 1: Daily streak

**How it counts.** Each day gets one status:

| Status | When | Keeps the streak |
| --- | --- | --- |
| Trained | A finished workout started on that date | Yes |
| Rest | You marked the day as rest | Yes |
| Freeze | A missed day covered by one of the month's freezes | Yes |
| Missed | None of the above, and the day is over | No |
| Open | Today, not yet trained or rested | Doesn't break it until midnight |

- **Rest cap:** at most 2 rest days per Monday-to-Sunday week, so rest stays planned rather than an escape hatch.
- **Freezes:** 2 per calendar month, used up automatically by the first missed days of the month. A third miss breaks the run. Unused freezes don't carry over.
- **The streak** is the run of consecutive kept days ending today (if kept) or yesterday. Today being open never breaks it.
- **Longest streak** is computed over all history.
- **Starting point:** the streak counts back through your existing history, so you don't start at zero.

**On screen.**
- **Today header:** "12-day streak · best 30" replaces "3 this week · 2-week streak".
- **Week strip:** trained days stay filled. Rest days get a dashed ring and freeze days a small mark, so a covered gap reads differently from a miss.
- **Today, when you haven't trained:** a secondary "Rest today" button below the start choices. Once marked, it reads "Resting today" with Undo, using the existing undo toast. When the week's 2 rest days are used, it says so instead.
- **Past days:** rest can be marked on a past day through the existing day selector, within the same weekly cap.

**Build.**
- **Data:** `day_log` gains `rest_day boolean not null default false` (migration `012_rest_day.sql`). No other storage.
- **Logic:**
  - New pure functions in `src/domain/streak.ts`: `dayStatuses(trained, rested, from, today)`, `currentStreak` and `longestStreak`.
  - The constants (2 rest days a week, 2 freezes a month) go in `src/domain/config.ts`.
  - The old `weekStreak` in `src/features/today/rhythm.ts` is removed.
- **Screens:** `TodayScreen.tsx` and `WeekStrip.tsx`, plus a new `setRestDay(date, on)` in `src/features/body/ops.ts`, enforcing the cap.
- **Tests:**
  - **Unit:** rest cap, freeze allocation by month, an open today not breaking the run, the longest-streak scan, and a month boundary inside a run.
  - **Playwright:** mark rest, see the streak hold; undo it.

**Accepted when:** your history shows the streak you'd count by hand. A rest day keeps it, a third miss in a month breaks it, and today stays open until midnight.

## Milestone 2: Finish summary

After Finish, instead of jumping to the history entry, you land on a summary of the workout you just did.

**Contents, top to bottom:**
1. Routine name, date, and the streak tick ("Day 13").
2. Duration, volume, working sets.
3. **Change since last time** for the same routine (or the last workout, if there was no routine): volume and duration, as up, level or down.
4. **Records:** each PR set, named ("Heaviest", "Best 1RM"), as in the existing PR list.
5. **Per exercise:** today's best set against last time's best, in the beat-green / level / below style of the set rows.
6. **Muscles worked:** working sets per muscle as a short ranked list. Milestone 5 swaps in the heat map.
7. **Done** goes to Today. The existing "Update the routine?" prompt moves onto this screen as a card, rather than appearing before it.

**Build.**
- **Route:** `/workout/history/:id/summary`, reachable later from the session detail screen as well.
- **Logic:** `src/domain/workout/summary.ts`, a pure function from the session, the previous comparable session and the PR data to the figures above. It reuses the existing volume, PR, comparison and per-muscle code.
- **Screens:** a new `SessionSummaryScreen.tsx`. `SessionScreen.tsx`'s `onFinished` routes there, and the routine prompt moves with it.
- **Tests:**
  - **Unit:** comparison picks the right previous session, warm-ups are excluded, and a routine change is handled.
  - **Playwright:** the existing finish flows land on the summary and still offer the routine update.

**Accepted when:** after a real session, the summary's volume, PRs and changes since last time match the history screens, and Done returns to Today.

## Milestone 3: Recovery, Sleep and Strain (revised 26 Oct 2026, shipped)

Revised after reviewing Pulse (github.com/adityaongit/pulse), an open-source Google Health dashboard modelled on WHOOP. Protocol takes Pulse's KPIs that can be built from Google's **daily** data, and its three-dial home design.

**Zero cost is a hard rule.** Everything runs on free tiers: Cloudflare Workers and KV, Supabase, and the Google Health API. The minute-by-minute heart-rate stream is never fetched; it is about 37,000 readings a day and wouldn't fit the free tier. That rules out Pulse's **Stress Monitor** and **Energy Bank**.

**Credit and licence.** Pulse is under the PolyForm Noncommercial licence, so personal use is allowed. Where we port its scoring, we keep its required copyright notices (Pulse, and noop, whose scoring Pulse ported) in a `NOTICE` file.

### Step 0: one-time set-up (done)

Google Cloud project, Health API, consent screen published "In production", OAuth client, client secret on Cloudflare. Done or in progress, apart from the secret.

### Step 1: spike (done)

Connecting in Settings saves 7 days of raw responses for every data type below. They're kept for 7 days in Cloudflare KV, so the build can be checked against what your Fitbit actually sends.

- **Recovery and vitals:** daily HRV, resting heart rate, oxygen saturation, breathing rate and skin temperature.
- **Ranges and zones:** your personal HRV and resting-HR ranges, heart-rate zones, and time in each zone.
- **Sleep and exercise:** sleep sessions with stages, and exercise sessions.
- **Activity:** steps, Active Zone Minutes and VO₂ max.

### Step 2: the KPIs

The phone does all the scoring. The Worker only passes Google's daily data through, because the free plan allows it 10 ms of processing per request.

| KPI | What you see | Built from | Method |
| --- | --- | --- | --- |
| **Recovery** | 0–100% dial, red below 34, yellow below 67, green above; "calibrating" until 7 good nights | HRV, resting HR, breathing rate, skin temperature, sleep | Pulse's recovery score with the fixes from its own evidence review:<br>• HRV compared on a log scale<br>• one smoothed baseline per signal, with minimum spreads<br>• re-anchors after a level shift<br>• weights HRV 55 / RHR 20 / sleep 15 / breathing 5 / skin 5 |
| **Drivers** | Under Recovery, e.g. "HRV below your usual: −11" | The recovery terms | Score minus the score with that term at baseline |
| **Sleep** | 0–100% dial: sleep against your sleep need; stages, efficiency, regularity | Sleep sessions and stages | Pulse's sleep performance and the Sleep Regularity Index |
| **Sleep planner** | "In bed by 22:40 for 100%" (also for 85% and 70%) | Sleep need, your usual wake time and efficiency | Pulse's sleep planner |
| **Strain** | 0–21 dial | Daily time in each heart-rate zone (not the minute stream), plus your logged lifting session | TRIMP from zone minutes. Close to Pulse's minute-level Strain, and validated against it on the spike data. |
| **Strain target** | A band on the Strain dial and a line such as "Aim for 10–13 today" | 28-day strain and today's Recovery | Pulse's strain target |
| **Health Monitor** | Card: "5 of 5 vitals in range" | Resting HR, HRV, breathing, SpO₂, skin temperature | Google's personal ranges where it gives them, otherwise your baseline ± 2σ |
| **Fitness level** | VO₂ max and its category for your age and sex | VO₂ max and your profile | FRIEND registry percentiles, as Pulse does |
| **Pulse Age** | An estimated age from your vitals, labelled as an estimate | VO₂ max, resting HR, sleep regularity, steps, weight | Pulse's healthspan model |

Not built: Stress Monitor and Energy Bank (minute heart-rate stream), Pulse's AI coach (paid API) and Journal impact (backlog, see below).

### Step 3: the screens (WHOOP-style)

**Today, top.** Three dials in a row, as in Pulse:
- **Sleep:** percent of sleep need, slate blue.
- **Recovery:** percent, coloured by band (red, yellow or green).
- **Strain:** 0–21, bright blue, with today's target band on the ring.

The streak moves into the header as a flame with its count, as Pulse does. A dial with no data shows an empty ring and "–". Recovery shows "Calibrating · 3 of 7 nights" until it has 7 good nights.

**Today, below the dials:**
- **Coach line:** one sentence from Recovery and Strain, e.g. "Recovered. Aim for 10–13 strain; go for the top set."
- **Health Monitor card:** how many vitals are in range.
- **Workout choices:** as now (start a routine, rest today).

**Detail screens** (tap a dial):
- **Recovery:** score, drivers, the five vitals against your ranges, and a 30-day trend.
- **Sleep:** score, stages bar, need against actual, regularity, planner, and a 30-day trend.
- **Strain:** score, the target band, time in each zone, today's lifting session, and a 30-day trend.

**Progress:** a "Health" view next to Training and Body, with trend charts for each KPI, Fitness level and Pulse Age. The charts reuse the existing chart components.

**Design system.** `DESIGN.md` changes:
- **Colours:** the dials bring WHOOP-style colours, which lifts the "no blue" rule for the health screens only. The training screens keep the ink-on-paper palette, with beat green and champagne.
- **New component:** the dial (a ring with its value and label).
- **Motion:** dials fill with a short spring when they appear, and appear already filled when reduced motion is on.

Pulse's design is inspired by WHOOP, but neither copies WHOOP's assets nor uses its name in the app, and Protocol won't either.

### Storage

New table `health_day` (migration `013_health_day.sql`), one row per date (the night ends on that date). It holds:

| Group | Fields |
| --- | --- |
| Sleep | `sleep_start`, `sleep_end`, minutes asleep, awake, deep, light and REM, efficiency |
| Recovery inputs | HRV ms, resting HR, breathing rate, SpO₂, skin temperature (and Google's baseline) |
| Ranges | Google's personal HRV and resting-HR ranges |
| Activity | Minutes in each heart-rate zone, steps, Active Zone Minutes, VO₂ max |
| Meta | `source`, `fetched_at` |

**Scores are computed on the phone, never stored**, as with everything else in Protocol. Rows sync through the normal outbox and appear in the export.

**Fetching.**
- When the app opens, it asks the Worker for any days it's missing, at most 30 days back on the first run.
- The Worker sends requests one at a time, 250 ms apart, which stays under Google's limit of 5 per second.
- It returns Google's daily payloads trimmed to the fields above.

### Order of work

1. Spike read and field mapping. **Opus:** turn the raw responses into `health_day` rows, with tests built from the recorded responses.
2. Scoring. **Opus:** port Pulse's recovery, baselines, sleep, regularity, strain and its target, health monitor, fitness level and healthspan, with the fixes listed above and unit tests. Strain from zone minutes is checked against Pulse's method.
3. Screens. **Sonnet:** dials, Today layout, the three detail screens, Health Monitor card, Progress › Health. **Opus** reviews before it ships.
4. Remove the spike capture code and KV keys.

**Accepted when:**
- Last night's sleep, HRV and resting HR match the Fitbit app, give or take rounding.
- The three dials render for real data and for missing data.
- Recovery calibrates on a fresh account.
- No paid service is used, and Disconnect really removes access.

### Backlog from Pulse (not in this milestone)

- **Journal impact:** next-day recovery after days you did or didn't do something, with confidence intervals. Protocol can add one thing Pulse can't: your training, such as "after leg days, recovery averages 8 lower".
- **Stress Monitor and Energy Bank:** only if they can be built for free.

## Milestone 4: Body measurements (shipped 26 Oct 2026)

Shipped as planned, with one change: the sheet shows your last reading per site as grey placeholder text rather than pre-filled values, so an old number is never saved under a new date by accident.

**Sites:** waist, chest, hips, neck, shoulders, left and right arm, left and right thigh, left and right calf. Each is optional, in cm.

- **Logging:** "Weigh-ins" becomes "Body". "Add measurements" opens one sheet with a field per site, pre-filled with your last values so you only change what moved.
- **Charts:** Progress › Body gets a chart per site with a table toggle, and waist change next to weight change.
- **Data:** new table `body_measurement` with date, site and cm, one row per site per date (migration `015_body_measurement.sql`; 014 went to the profile settings). Removing a value uses the undo toast.
- **Tests:**
  - **Unit:** latest value per site and change over a range.
  - **Playwright:** add a set of measurements, edit one, undo a removal.

**Accepted when:** a month of measurements reads back correctly on the charts, and export includes them.

## Milestone 5: Muscle heat map (shipped 26 Oct 2026)

**What it is.** A front and back body outline with 16 regions, matching the library's muscle groups: abdominals, abductors, adductors, biceps, calves, chest, forearms, glutes, hamstrings, lats, lower back, middle back, quadriceps, shoulders, traps and triceps.

- **Shading:** each region is shaded by working sets in the period. A secondary muscle counts half, so the map isn't driven only by the main mover.
- **Legend:** a set-count key with 0, 1–4, 5–9 and 10+ steps, so it reads without colour alone. Tapping a region lists its sets and exercises.

**Where it appears:**
- **Progress › Training:** replaces "Working sets per muscle" for the selected week. The list stays available as the table toggle.
- **Finish summary:** replaces the "Muscles worked" list from milestone 2.

**Build.**
- The outline is hand-drawn SVG kept in the repo (no image licence to worry about), in `src/components/MuscleMap.tsx`. Colours come from the design tokens, so it works in light and dark.
- The per-muscle counts already exist (`weeklyMuscleSets`); half-weighting for secondary muscles is the one logic change.
- **Tests:**
  - **Unit:** secondary-muscle weighting.
  - **Playwright:** regions get the right shade and accessible labels ("Chest, 12 sets").

**Accepted when:** a push day lights up chest, shoulders and triceps, and the counts match the table view.

## Which model builds what

Each task goes to a subagent on the model that fits it. Opus 5.5 handles anything where a subtle mistake loses data, leaks a login or miscounts the streak. Sonnet 5.5 handles screens, tests and well-specified building work. Opus reviews every milestone's full change before it ships, whichever model wrote it.

| Milestone | Opus 5.5 | Sonnet 5.5 |
| --- | --- | --- |
| 1 Daily streak | Streak rules in `streak.ts` and their edge-case tests (freezes, month boundaries, the open day) | Rest-day button, week strip marks, migration 012, Playwright test, fixing the failing linear-progression test |
| 2 Finish summary | Choosing the "previous comparable session" in `summary.ts` | Summary screen, moving the routine prompt, route, tests |
| 3 Recovery, Sleep and Strain | Google connection in the Worker (done); spike reading and field mapping; porting and fixing Pulse's scoring | Dials, Today layout, detail screens, Health Monitor card, Progress › Health, migration 013, UI tests |
| 4 Body measurements | – | All of it: table, sheet, charts, tests |
| 5 Muscle heat map | – | SVG body outline, shading, legend, secondary-muscle weighting, tests |

Fable 5.1 isn't assigned anything: I don't have reliable information on what it's best at, so I won't guess.

## How each milestone ships

- Typecheck, lint, unit tests and Playwright pass. The one already-failing linear-progression test gets fixed in milestone 1, so the suite is fully green from then on.
- Any migration goes to you first, to apply in the Supabase SQL editor before the app version that writes it is deployed. Otherwise sync holds those rows until the column exists, as with migration 011.
- Each milestone goes on its own branch, deploys to Cloudflare, and you use it at the gym before the next one starts.
- The PRD and `DESIGN.md` are updated as each milestone ships: decisions, screen roles, the new tables.

## Open questions

| Question | Default if you don't say |
| --- | --- |
| Can rest be marked on past days, or only today? | Past days allowed, within the 2-per-week cap |
| Should the streak count from your first logged workout, or start fresh now? | Count from history |
| Publish the Google app as unverified, or stay in Testing (possible weekly reconnects)? | Decide in step 0 once confirmed |
| Which Progress chart matters most for recovery: readiness, sleep or HRV? | Readiness first |
| Measurement sites: keep left and right separate, or one value per pair? | Separate |
