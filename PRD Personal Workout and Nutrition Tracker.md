# PRD: Personal Workout and Nutrition Tracker

Oct 4, 2026 · Kept as a record of how Delta was designed; personal details removed.

## Status (8 Dec 2026)

This PRD began as the v1 requirements and grew a dated decision log at the end. Sections are kept as written, with a **Status** note wherever the app has since changed. In short, Delta today is:

- **In the app:** the workout logger (routines, live sessions, records, finish summary, history, charts, muscle heat map), a daily streak with rest days and freezes, body weight with a trend line and body measurements, and Fitbit data through the Google Health API (Recovery, Sleep, Strain, Health Monitor, Energy, Activity with steps, Fitness level and Pulse Age).
- **Not in the app any more: food tracking.** The food diary, ingredient library, recipes, built-in Indian dishes, barcode scanning and AI meal logging were built in October 2026 and removed on 20 Oct 2026. Calories and macros are logged in the Fitbit app instead, and Delta reads the totals from the Fitbit food log. Why, and what was tried, is under [Food module](#food-module) and [Food, revisited](#food-revisited-912-nov-2026).
- **Dormant:** adaptive maintenance and goal-based calorie targets needed Delta's own food diary, so they no longer run. Their code and tables are kept.
- **Tabs:** Today, Workout and Progress. Settings opens from Today.

## Summary

*Status: this is the v1 summary. The food diary it describes was removed on 20 Oct 2026; see Status above.*

A single-user, phone-only installable web app with two modules behind one daily dashboard: a set-by-set workout logger and a food diary built around home-cooked Indian recipes. Its purpose is to make logging fast enough to do every day, and to tell the user their true maintenance calories from their own data. The focus is to ensure that logging data is seamless and does not feel like effort.

This PRD is the input for Claude Code. Product requirements say what to build; the Technical decisions section fixes the choices that are expensive to change later. Claude Code should write its own implementation plan per milestone and have it approved before coding.

**In v1**

- Workout: user-built routines, flexible live sessions, weights, bodyweight and cardio, last-time values, set types, supersets, PRs, progress charts. Having a catalog of all the popular exercises that I can choose from helps
- Food: seeded Indian ingredient library, recipe builder, logging by servings or cooked weight, barcode scan for packaged foods, full macros.
- Body: daily weigh-in, trend weight, weekly recalculated maintenance calories.
- Platform: offline-first, cloud-synced, one login.

**Out of v1**

- AI photo, voice or text food logging.
- Rest timer, suggested next weights or auto-generated workouts. *(Rest timer and suggested next weights shipped after v1, in the "coach" update. The rest timer was removed again on 4 Nov 2026; suggested next weights remain.)*
- Social features, sharing, coaching.
- Micronutrients, water, sleep, wearable or health-platform integrations.
- Cardio calories adjusting the daily budget.
- Tablet or desktop layouts.

## Goals and success criteria

**Goals**

1. Log every set of every workout with less effort than a notebook.
2. Log a full day of home-cooked food in under 2 minutes once recipes are saved.
3. Show, each day, calories and macros remaining against a maintenance target the app keeps correct.
4. Never lose data and never block logging because of a bad connection.

**Success criteria**

| Area | Measure | Target |
| --- | --- | --- |
| Set logging | Taps to log a set that repeats last session's values | 1 |
| Set logging | Taps to log a set with changed weight and reps | 3 or fewer, plus typing |
| Food logging | Time to log a saved recipe or recent food | Under 10 seconds |
| Food logging | Time to build a new 6-ingredient recipe | Under 90 seconds |
| Offline | Features usable with no connection | All except first barcode lookup and sign-in |
| Start-up | Time from tapping the icon to a usable screen | Under 2 seconds on a repeat visit |
| Adherence | Days with food logged, after 30 days of use | 85% or more |
| Maintenance | Trend weight drift while eating at target, after week 4 | Within 0.25 kg per week |

**Non-goals**

- Supporting other users, accounts or sharing.
- Matching the food database size of commercial apps. The library is personal and grows through use.
- Prescribing training. The app records and reports; the user decides.

## App structure

*Status: the Food tab was removed on 20 Oct 2026. The app now has three tabs: Today, Workout and Progress. Today shows the Sleep, Recovery and Strain dials, a coach card, Health Monitor, Activity (steps and Zone minutes), My Day (week strip and training) and Energy and Weight tiles, not calories and macros remaining.*

The app has four bottom tabs, sized for one-handed use: Today, Workout, Food and Progress. Settings sits behind an icon on Today.

| Tab | Purpose | Main contents |
| --- | --- | --- |
| Today | The daily dashboard and the fastest route into logging | Today's planned routine with a Start button; calories and macros eaten and remaining; weigh-in prompt and trend weight; sync status |
| Workout | Plan and log training | Routines, start empty workout, active session, history, exercise library |
| Food | Log and manage food | Diary by meal, add food, recipes, ingredient library, barcode scan |
| Progress | Review over time | Weight trend, maintenance estimate, calorie adherence, strength and volume charts, PR list |

**Today dashboard requirements**

- Shows the routine assigned to today's weekday, if any, with Start. If none is assigned, shows Start empty workout and the routine list.
- If a session is in progress, the dashboard and every tab show a persistent Resume bar with elapsed time.
- Shows calories as eaten, target and remaining, with protein, carbs and fat as three progress bars.
- Shows a weigh-in field until today's weight is entered, then the trend weight and 7-day change.
- A date switcher allows viewing and editing any past day.
- A small indicator shows synced, syncing, or number of changes waiting to sync.

## Workout module

Routines are templates the user builds; a session is a copy the user can change freely while training. This is what keeps a fixed plan and day-of flexibility compatible.

### Exercise library

- Seeded with about 150 popular exercises taken from an openly licensed exercise dataset found online (for example free-exercise-db or wger, with the licence checked at build), each with a name, primary muscle group, secondary muscle groups, equipment and a tracking type.
- The user can add, edit and archive custom exercises.
- Tracking types determine the set fields:

| Tracking type | Set fields | Examples |
| --- | --- | --- |
| Weight and reps | kg, reps | Bench press, leg press |
| Bodyweight | reps, optional added kg or assist kg | Pull-up, dip, push-up |
| Cardio | duration, distance in km | Treadmill run, cycling |

### Routines

- A routine is an ordered list of exercises, each with planned sets (set type, target reps or rep range, optional target weight).
- Routines can be assigned to one or more weekdays. Assignment is optional and only drives the Today suggestion.
- The user can create, duplicate, reorder, edit and archive routines. Limit the number of routines to 10
- No routines are seeded; the user builds their own.

### Live session

- A session starts from a routine or empty. Starting from a routine copies its exercises and planned sets into the session.
- During a session the user can add, remove, reorder and swap exercises, and add or delete sets. None of this changes the routine.
- On finishing a session that differs from its routine, the app asks once: update the routine with these changes, or keep the routine as is.
- Each set row shows the previous value for the same exercise and set number from the most recent session containing that exercise, regardless of routine.
- Tapping the tick on an empty set row fills it with the previous value and marks it done. Weight and reps use a large numeric keypad with plus and minus steppers (2.5 kg and 1 rep steps).
- New sets default to the values of the set above.
- Each exercise and each session can carry a free-text note. The exercise note from last time is shown.
- A session can be discarded, or finished with unticked sets dropped. Past sessions can be edited and deleted.
- The session survives closing the app, a phone restart and loss of connection.

### Set types and supersets

- Set types: normal, warm-up, drop set, failure. The type is changed by tapping the set number.
- Warm-up sets are excluded from volume, PRs and previous-value matching for working sets.
- Two or more exercises can be grouped as a superset. Grouped exercises are visually linked.

### Rest timer

There is no rest timer in v1. Rest is self-paced: how long to wait depends on how hard the last set was and how recovered the user feels. The app must not start a countdown, prompt, vibrate or play a sound between sets, and stores no rest durations.

### Cardio

- Logged as one or more entries of duration and distance. Pace is derived. No calories burned are recorded.

### Personal records

- Tracked per exercise: heaviest weight, best estimated one-rep max, most reps at a given weight, and highest single-set volume. For cardio: longest distance and longest duration.
- Estimated one-rep max uses the Epley formula: weight × (1 + reps / 30), for sets of 1 to 12 reps.
- A PR is flagged on the set as it is ticked, and listed in the session summary.

### History and charts

- Session history as a list and a month calendar, with duration, total volume and PR count per session.
- Per exercise: full set history, and charts of estimated one-rep max, top-set weight and session volume over time.
- Per week: working sets per muscle group, and number of sessions.
- Charts offer 1 month, 3 months, 1 year and all-time ranges.

## Food module

> **Status: removed from the app on 20 Oct 2026.** Everything in this section was built and shipped (library, recipes, diary, barcode scanning, built-in dishes and AI meal logging), then taken out. Food is now logged in the Fitbit app, and Delta reads the day's calories and macros from the Fitbit food log through the Google Health API (see [Google Health, more of it](#google-health-more-of-it-28-oct-2026)).
>
> **Why it was removed:**
> - **Barcode lookups mostly failed.** Scanning used Open Food Facts, a free, volunteer-built database. Its coverage of Indian packaged products is thin, and many entries have no nutrition values, so roughly 9 scans in 10 found nothing usable. The code was correct; the data wasn't there. The Fitbit app's commercial food database found the same products.
> - **The ingredient and dish data wasn't comprehensive enough to log real days.** About 360 ingredients (IFCT 2017, USDA) and 351 built-in dishes (INDB) covered common home cooking, but not the variety of home-cooked and restaurant meals actually eaten, so days couldn't be logged completely.
> - **One place to log.** The owner already logged food in Fitbit, which works well, and keeping two diaries was worse than one.
>
> **What remains:** the tables (`food_item`, `food_unit`, `recipe`, `recipe_ingredient`, `diary_entry`), the portion maths and the Worker's `/api/meal-parse` endpoint are kept but unused, so the module could return. `/food` links redirect to Today. Whether to bring it back was revisited in November; see [Food, revisited](#food-revisited-912-nov-2026).

The food module is built on three things: ingredients with known nutrition, recipes assembled from ingredients, and a diary that records what was eaten. A recipe portion can be logged by servings or by cooked weight.

### Food items (ingredients and packaged foods)

- Every food item stores calories, protein, carbohydrate and fat per 100 g (or per 100 ml for liquids), a source, and optional household units.
- Household units convert a named measure to grams for that item, for example 1 tsp oil, 1 tbsp ghee, 1 katori cooked rice, 1 medium roti, 1 egg. The user can add and edit units per item.
- The library is seeded with about 150 raw Indian staples across these groups: dals and legumes; rice, millets and other grains; flours; vegetables; fruit; oils, ghee and butter; milk, curd, paneer and other dairy; eggs, chicken, fish and meat; nuts and seeds; sugar and jaggery; calorie-bearing spices and condiments.
- Seed values must come from a named source (Indian Food Composition Tables 2017 first, USDA FoodData Central as fallback), recorded per item. Claude Code collects the values from these published sources online. Values must not be estimated by the model.
- The user can add custom items by typing label values, and can edit or archive any item.
- About 350 common Indian dishes are built in from the Indian Nutrient Databank (INDB). Each is an editable recipe, and where INDB's values pass its own checks, also a ready-made dish item logged by serving. Fried dishes are recipes only and carry a warning, because INDB counts all of the frying oil.

### Barcode scan

- The user scans a barcode with the phone camera. The app looks the code up in Open Food Facts and shows the product name and per-100 g values for confirmation before saving.
- If the product is not found, or values are missing, the app opens the manual entry form with the barcode pre-filled.
- A confirmed item is saved to the library with its barcode. Scanning it again is instant and works offline.
- Typical use: Greek yogurt, frozen berries, protein powder, packaged bread.

### Recipes

- A recipe is a named list of food items with quantities, entered in grams or household units. Search-and-add must support adding several ingredients in a row without leaving the screen.
- The recipe shows running totals for the whole pot as ingredients are added.
- The user sets the number of servings the recipe makes. This is required and defaults to 1.
- The user may enter the total cooked weight in grams. This is optional and can be updated each time the dish is cooked.
- Recipes can be duplicated and edited, which covers variants such as the same dal with less oil.

### Logging a portion

| Method | User enters | Calculation | When to use |
| --- | --- | --- | --- |
| Servings | Number of servings eaten, decimals allowed | Pot totals × servings eaten / servings made | No scale to hand, or the dish divides evenly |
| Cooked weight | Grams eaten | Pot totals × grams eaten / total cooked weight | Scale available; most accurate |

- The log screen for a recipe offers both methods and defaults to cooked weight, because a kitchen scale is available. If the recipe has no total cooked weight yet, it falls back to servings with a prompt to add one.
- When logging, the user can adjust today's batch (ingredient quantities and cooked weight) without changing the saved recipe, or choose to save the changes back.
- Single food items are logged in grams or a household unit.

### AI meal logging (added after v1)

- From Add food, **Describe** takes a typed or dictated meal ("2 rotis, a katori of dal makhani and some salad"). A photo follows in a later phase.
- An open-weight model (Llama 4 Scout on Cloudflare Workers AI, free tier) lists the foods, counts and approximate grams. It never gives nutrition values.
- The phone matches each item to the library. It prefers foods you've logged before, then your recipes, built-in dishes and plain ingredients, depending on whether the item is a prepared dish or a food eaten as it comes.
- A review sheet shows each match, its amount and its calories. You can change the match, change the amount, or remove a row. A food not in the library is never given invented values.
- Saved entries are normal diary entries tagged `ai_meta`, so Settings can show how often suggestions were kept as they were.
- Online only. Offline or in local-only mode the button is hidden.

### Diary

- Each day has four meals: breakfast, lunch, dinner and snacks. Each meal lists its entries with calories and macros, and a meal subtotal.
- Adding food opens a search across recipes and food items, with Recent and Frequent lists shown first.
- Copy a meal or a whole day from any previous date.
- Each diary entry stores its own calories and macros at the time of logging. Later edits to a recipe or food item do not change past days.
- Entries can be edited, moved between meals and deleted.
- The user can mark a day as complete. Only complete days feed the maintenance calculation.

## Body weight and adaptive maintenance

> **Status:** weigh-ins and trend weight are live, and a Fitbit-linked scale fills days without a typed weigh-in. Onboarding, the weekly maintenance check-in, goals and calorie targets are **dormant** since 20 Oct 2026, because they need complete food days logged in Delta. Their code (`src/domain/body/maintenance.ts`) and the `target` table are kept. In their place, the Energy screen compares calories eaten (Fitbit food log) with calories burned (Google) and checks the week against the weight trend.

The app starts from a formula estimate of maintenance calories and replaces it with one calculated from the user's own intake and weight trend after about three weeks. The exact formula is in Technical decisions.

### Onboarding

- Collects sex, date of birth, height, current weight and activity level (sedentary, light, moderate, very active).
- Shows the estimated maintenance calories and default macro targets, all editable before saving.
- Default macros: protein 1.8 g per kg of body weight, fat 25% of calories, carbohydrate the remainder. The user can override any of them.

### Weigh-ins

- One weight per day in kg, entered from Today. Past days can be added or corrected.
- The app shows trend weight, a smoothed value that filters daily water fluctuation, alongside the raw readings.
- Missed days are allowed and do not break the trend.

### Weekly recalculation

- Once a week the app recalculates maintenance calories from the last 21 days of complete food days and trend weight.
- The result is shown as a check-in card on Today: previous target, new target, and the data behind it (average intake, trend weight change, days used).
- The user accepts the new target or keeps the old one. Targets never change silently.
- If there is not enough data, the card says what is missing, for example 6 more complete food days needed.
- A manual override of the calorie target is always available in Settings, and pauses automatic proposals until switched back.

### Goals (added after v1)

- The user picks a goal: maintain, cut or gain, with a weekly rate as a percentage of body weight (cut 0.25–1 %, default 0.5 %; gain 0.1–0.5 %, default 0.25 %).
- The calorie target is maintenance minus (or plus) rate × trend weight × 7,700 / 7, rounded to 10 kcal. A cut never goes below resting energy or 1,200 kcal.
- The weekly check-in moves the maintenance estimate, stored on each target; the target follows from it under the goal. The card shows maintenance old and new, and the target accepting would set.
- On a cut, default protein rises to 2.0 g per kg. Today shows the target's breakdown, and the weigh-in shows the 7-day change against the plan.
- A manual target while maintaining is taken as maintenance; on a cut or gain it is what the user eats, and maintenance carries on underneath.

### Progress views

- Weight: raw readings and trend line.
- Maintenance estimate over time.
- Daily calories against target, and weekly average intake.
- Macro averages by week.

## Non-functional requirements

- **Offline-first.** Every read and write works with no connection. The only exceptions are first sign-in and the first lookup of an unknown barcode.
- **Phone only.** Built for Chrome on Android and tested on a Samsung Galaxy S24 FE, in portrait from 360 px wide. iPhone is not a target. Primary actions sit in the lower half of the screen. Touch targets are at least 44 px. No hover-dependent interactions.
- **Gym conditions.** Large numerals, high contrast, dark theme by default with a light option. The screen stays awake during an active session where the platform allows.
- **Speed.** Ticking a set or adding a diary entry updates the screen immediately, without waiting for the network.
- **Installable.** Adds to the home screen with its own icon and opens full-screen without browser controls.
- **Data safety.** Data lives on the phone and in the cloud. Settings offers a full export as JSON and CSV. Deletes are recoverable for 30 days.
- **Privacy.** One account. Data is readable only by that account. No analytics or third-party trackers.
- **Units.** Kilograms, grams, kilometres, kilocalories. No unit switching in v1.
- **Cost.** Runs on free hosting and backend tiers for a single user.

## Technical decisions

These five decisions are fixed. Claude Code should not revisit them without asking; everything else is its call.

### 1. Stack and cloud backend

| Layer | Decision | Reason |
| --- | --- | --- |
| App | React, TypeScript, Vite, as a progressive web app (vite-plugin-pwa) | Installable on any phone, no app store, well-supported offline tooling |
| Styling | Tailwind CSS | Fast to build consistent mobile layouts |
| Local database | IndexedDB through Dexie | The app's source of truth for the screen; works offline; holds years of single-user data comfortably |
| Cloud backend | Supabase: Postgres, Google sign-in, row-level security | Relational data fits the model; plain SQL export; free tier fits one user |
| Hosting | Static hosting on Cloudflare Pages or Vercel *(built as a Cloudflare Worker with static assets, which also runs the server code added for Google Health)* | Free, HTTPS by default, which installation and camera access require |
| Charts | Recharts | Sufficient for line and bar charts on a phone |
| Barcode | Native BarcodeDetector where available, ZXing library as fallback; product data from the Open Food Facts API *(removed with food tracking on 20 Oct 2026)* | Chrome on Android supports native detection, with the library as a safety net; open data, no key needed |
| Tests | Vitest for all calculation code; Playwright in a phone viewport for the main flows | The formulas and portion maths must be provably right |

- Row-level security restricts every table to rows where the user ID matches the signed-in user. Sign-in is by Google account only, so the app holds no password and relies on Google's two-step verification. Access is limited to the owner's one Google account, and new sign-ups are disabled once it exists.
- There is no custom server. All logic runs in the app; Supabase is storage and auth only. *(Changed in October 2026: a small Cloudflare Worker now holds the Google Health connection and fetches Fitbit data. All scoring and other logic still runs in the app.)*
- All calculation logic (portion maths, estimated one-rep max, PR detection, trend weight, maintenance) lives in pure functions with unit tests, separate from the interface.
- Free-tier terms for Supabase, including pausing of inactive projects, should be checked at set-up.

### 2. Offline-first sync

The screen reads and writes only the local database. A sync engine copies changes to and from Supabase in the background.

- Every row has a client-generated UUID, so records can be created offline and linked to each other before they reach the server.
- Every row carries `updated_at` (set by the device at each change), `deleted_at` (soft delete) and a server-assigned `synced_at`.
- Each local write also adds an entry to a local outbox table, in the same transaction.
- **Push:** the engine sends outbox entries in order as upserts and removes each on success. Failures retry with backoff.
- **Pull:** for each table, the engine fetches rows whose `synced_at` is later than the last pull and merges them locally.
- **Conflicts:** last write wins per row, comparing `updated_at`. This is acceptable because there is one user, normally on one phone.
- **Triggers:** on app open, on returning to the foreground, on regaining connection, and a few seconds after any write.
- Sync must not depend on the Background Sync API, which is not available in all phone browsers.
- The service worker precaches the whole app shell so the app opens with no connection.
- The app requests persistent storage on first run. The auth session is stored so the app opens signed-in when offline.
- Session elapsed time is derived from the stored start time, so it stays correct after screen lock or backgrounding.

### 3. Data model

All tables also carry `id`, `user_id`, `created_at`, `updated_at`, `deleted_at` and `synced_at`.

| Table | Key fields | Notes |
| --- | --- | --- |
| profile | sex, date\_of\_birth, height\_cm, activity\_level, theme; sleep\_need\_min, bar\_kg, plates\_kg (JSON), rest\_default\_s, rest\_barbell\_s; steps\_goal | One row. The settings from migration 014 are optional; null means the app's default. The rest columns are unused since the rest timer was removed. `steps_goal` (migration 018) is the Activity card's daily goal; null means 10,000 |
| exercise | name, tracking\_type, primary\_muscle, secondary\_muscles, equipment, is\_custom, archived | Seeded plus custom |
| routine | name, weekdays, sort\_order, archived | Template |
| routine\_exercise | routine\_id, exercise\_id, sort\_order, superset\_group, planned\_sets (JSON: set type, target reps, target kg) | Planned sets kept as JSON; they are never queried individually |
| workout\_session | routine\_id (nullable), started\_at, finished\_at, note | A session is independent of its routine after creation |
| session\_exercise | session\_id, exercise\_id, sort\_order, superset\_group, note |  |
| session\_set | session\_exercise\_id, set\_number, set\_type, weight\_kg, reps, duration\_seconds, distance\_km, completed\_at | One row per set; the basis for history, PRs and charts |
| food\_item | name, kind (ingredient or packaged), basis (100 g or 100 ml), kcal, protein\_g, carb\_g, fat\_g, barcode, source, archived | Seeded, scanned or custom |
| food\_unit | food\_item\_id, label, grams | Household units |
| recipe | name, servings\_made, cooked\_weight\_g (nullable), archived |  |
| recipe\_ingredient | recipe\_id, food\_item\_id, quantity, food\_unit\_id (nullable), grams | Grams always stored, whatever unit was entered |
| diary\_entry | date, meal, food\_item\_id or recipe\_id, log\_method (grams, unit, servings, cooked weight), quantity, kcal, protein\_g, carb\_g, fat\_g, batch\_snapshot (JSON, nullable) | Nutrition is stored on the entry, so history never changes |
| day\_log | date, weight\_kg, food\_complete, rest\_day | One row per date; rest\_day from migration 012 |
| target | effective\_date, kcal, protein\_g, carb\_g, fat\_g, source (formula, adaptive, manual), inputs (JSON) | History of targets and the data behind each |
| health\_day | date, sleep (start, end, minutes, stages, efficiency), hrv\_ms, resting\_hr, breathing\_rate, spo2\_pct, skin temperature, heart-rate zone minutes, steps, vo2\_max, source, fetched\_at | One row per date from Google Health (migration 013); scores are computed, never stored |
| body\_measurement | date, site (waist, chest, hips, neck, shoulders, left and right arm, thigh and calf), cm | One row per site per date, id from date and site (migration 015) |
| fitbit\_workout | date, start and end time, exercise type, name, active minutes, average heart rate, kcal, steps, distance, zone minutes, hidden | One row per workout Fitbit recorded (migration 017). Read-only except `hidden` |

*Status: `food_item`, `food_unit`, `recipe`, `recipe_ingredient`, `diary_entry` and `target` are dormant since food tracking was removed. `health_day` also holds energy, the Fitbit food log's totals and scale readings (migrations 016–017).*

- Dates are local calendar dates stored as text (YYYY-MM-DD), not timestamps, so a day never shifts with time zone.
- Personal records, trend weight, estimated one-rep max and all chart series are computed from these tables, never stored.
- Rows are never hard-deleted by the app. A soft-deleted row is purged after 30 days.

### 4. Adaptive maintenance formula

**Starting estimate.** Mifflin-St Jeor resting energy, times an activity factor (sedentary 1.2, light 1.375, moderate 1.55, very active 1.725). W is weight in kg, H is height in cm, A is age in years; s is +5 for men and −161 for women.

```latex
\text{maintenance}_0 = (10W + 6.25H - 5A + s) \times \text{activity factor}
```

**Trend weight.** An exponentially weighted moving average of daily weigh-ins. It starts at the first weigh-in. On a day with no weigh-in the trend is carried forward unchanged.

```latex
\text{trend}_t = \text{trend}_{t-1} + 0.1 \times (\text{weight}_t - \text{trend}_{t-1})
```

**Measured expenditure.** Over a window of N = 21 days, average intake minus the energy stored or lost as body mass, using 7,700 kcal per kg.

```latex
\text{expenditure} = \overline{\text{intake}} - \frac{(\text{trend}_{\text{end}} - \text{trend}_{\text{start}}) \times 7700}{N}
```

**Weekly update.** The target moves halfway toward the measured value, limited to 150 kcal per week, and is rounded to the nearest 10 kcal.

```latex
\text{maintenance}_{\text{new}} = \text{maintenance}_{\text{old}} + \operatorname{clamp}\big(0.5 \times (\text{expenditure} - \text{maintenance}_{\text{old}}),\ -150,\ 150\big)
```

Rules:

- Average intake uses complete food days only. The update runs only if the window has at least 14 complete food days and at least 10 weigh-ins.
- If a measured expenditure falls outside 1,200 to 4,500 kcal, no proposal is made and the card asks the user to check their data.
- The calorie target equals the maintenance estimate when the goal is to maintain. A cut or gain sets it below or above (see Goals); the formula always runs on maintenance.
- Macro targets are recomputed from the new calorie target and current trend weight unless the user has overridden them.
- The constants (0.1 smoothing, 21-day window, 0.5 step, 150 kcal cap, 14 and 10 day minimums) live in one configuration file.

### 5. Milestone order

The build proceeds in the five milestones below, each usable on its own. Sync is built in milestone 1, not added at the end, because retrofitting it would mean reworking every data access.

## Milestones

Each milestone ends with the app deployed and installed on the phone, and is accepted by using it for real before the next begins.

| # | Milestone | Scope | Accepted when |
| --- | --- | --- | --- |
| 1 | Foundation and workout logger | Project set-up, sign-in, local database, sync engine, installable shell, four-tab navigation; exercise library, routines, live session with previous values; session history | A full gym session is logged in airplane mode and appears in Supabase after reconnecting. A set repeating last time's values takes one tap. Closing the app mid-session loses nothing. |
| 2 | Workout depth | Set types, supersets, bodyweight and cardio tracking types, PR detection, exercise and muscle-group charts, session editing | Warm-up sets are excluded from PRs and volume. A PR is flagged when set. Charts match hand-calculated values in tests. |
| 3 | Food library and recipes | Seeded ingredient library with household units, custom items, recipe builder, logging by servings and by cooked weight, diary with meals, recent and frequent, copy meal or day | A 6-ingredient recipe is built in under 90 seconds. The same recipe logged by servings and by cooked weight gives matching totals in tests. Editing a recipe leaves past days unchanged. |
| 4 | Barcode scan | Camera scanning, Open Food Facts lookup, confirmation screen, manual fallback, saved items | A packaged product is scanned, confirmed and logged. A second scan of the same product works offline. An unknown barcode leads to manual entry with the code kept. |
| 5 | Adaptive maintenance and dashboard | Onboarding estimate, weigh-ins, trend weight, weekly check-in card, target history, Today dashboard, Progress tab, data export | The formula passes unit tests against worked examples. The check-in card states what data is missing when it cannot run. Export produces complete JSON and CSV. |

Until milestone 5, Today shows a simple version: the day's routine and a calorie total against a manually entered target.

## Open questions and assumptions

**To confirm before the build starts**

- [x] Which phone: iPhone or Android? On iPhone, keeping the screen awake during a session is less reliable, and camera scanning uses the fallback library. ---- Android
- [ ] Is email and password sign-in acceptable, or is Google sign-in preferred? ---- Whatever is better from a security perspective
- [ ] Is a kitchen scale available day to day? This decides whether cooked weight or servings is the default on the log screen. --- Kitchen scale is available

**To deliver during the build**

- [ ] Seed list of about 150 ingredients with sourced values and household units, for review before milestone 3. --- Pick that up online
- [ ] Seed list of about 150 exercises with muscle groups, for review during milestone 1.  --- Pick that up online

**Assumptions made**

- Four fixed meals per day (breakfast, lunch, dinner, snacks).
- One weigh-in per day, in kg.
- Weight steps of 2.5 kg on the keypad stepper; any value can be typed.
- Dark theme by default.
- Raw-ingredient values are used for recipes. Cooked household units, such as 1 katori cooked rice, apply only when logging a single item directly.
- Average intake in the maintenance formula treats incomplete days as similar to complete ones. Marking days complete honestly matters more than logging every day.

## v2 roadmap (agreed 6 Oct 2026)

*Status: superseded. Goals and AI meal logging shipped and then went with food tracking on 20 Oct 2026; the food items below were never built. Body measurements and wearables (sleep, recovery, steps) shipped later through the plan in the next section.*

All five v1 milestones are shipped, plus the coach layer and 351 built-in Indian dishes from INDB. The user's goal is body recomposition; the biggest friction is food logging, and there is not enough insight coming back out.

| Priority | Item | Why now or later |
| --- | --- | --- |
| Now | Goal-based targets (cut, maintain, gain) | Done. Without it, eating "on target" could never produce a cut. |
| Now | AI meal logging (text, then photo) on Cloudflare Workers AI with open-weight Llama, free tier | Text done. In a 20-meal eval, 98% of foods were matched right first time, at about 23 of the 10,000 free daily neurons a meal. Photo is next. |
| Next | Weekly recomp summary: weight rate vs plan, intake vs target, protein days, strength trend | Needs 2–3 weeks of data to be useful. |
| Next | Quick add (calories and macros only) and saved meals | Re-rank after seeing what AI logging removes. |
| Later | Reminders (Web Push), fibre, body measurements, plateau hints | Useful, not urgent. |
| Not now | Cardio calories, wearables, micronutrients, water, sleep, social, paid AI models | Off-goal, impossible from a PWA, or double-counting what adaptive maintenance already measures. |


## Next: Hevy parity, streak and Fitbit (agreed 26 Oct 2026)

The roadmap above is superseded by `PLAN Hevy parity, streak and Fitbit.md`. Wearables and sleep move from "Not now" to milestone 3, through the Google Health API on the Worker, since the Fitbit Web API shuts down in late 2026.

- **Milestone 1, daily streak (shipped):** a day counts if you trained or marked it as rest (up to 2 a week). Each calendar month covers your first 2 missed days. `day_log.rest_day` was added in migration 012.
- **Milestone 2, finish summary (shipped):** Finish opens a summary at `/workout/history/:id/summary` with duration, volume, working sets, the change since the comparable past session, records, best set per exercise and muscles worked. The "Update the routine?" prompt is a card on it. A routine session compares with the last run of that routine; a session without a routine compares only with an earlier one sharing at least half its exercises.
- **Milestone 3, recovery, sleep and strain (shipped):** revised after reviewing [Pulse](https://github.com/adityaongit/pulse). Protocol takes Pulse's KPIs that need only Google's daily data (Recovery with drivers, Sleep with regularity and a bedtime planner, Strain and its target, Health Monitor, Fitness level, Pulse Age) and shows them as WHOOP-style dials on Today. Zero cost is a hard rule, so the minute heart-rate stream, and with it Stress Monitor and Energy Bank, is out.
  - **Shipped:** the Google Health connection (OAuth with PKCE, refresh token encrypted in Cloudflare KV), a privacy policy page at `/privacy` for Google's consent screen, and a daily `health_day` table (migration 013) that the app fills on open.
  - **Scoring:** ported from Pulse with the fixes from its own evidence review (credits in `NOTICE`), checked against a real week of the owner's Fitbit data.
  - **Screens:** Sleep, Recovery and Strain dials on Today with a coach line and a Health Monitor card; detail screens under `/health/*`; Progress › Health with trends, Fitness level and Pulse Age. Data more than a day old is flagged as stale, and today's strain is labelled partial.
  - **Known limits:** Recovery calibrates for 7 nights; Fitness level and Pulse Age wait for a VO₂ max from Fitbit; the strain target starts at a population default (10–14) until 28 days of history exist.
  - **Technical decision 1 changes:** there is now server code. The Worker holds the Google token and fetches health data. Everything else is still local-first, and the Worker does no heavy computation.
- **Milestone 4, body measurements (shipped 26 Oct 2026):** the Weigh-ins screen became **Body**. One sheet takes any of 11 sites in cm, showing your last reading per site as grey placeholder text so only what you measured is saved; each day is a card you can correct or clear, with Undo. Progress › Body charts each measured site and puts waist change beside weight change. Table `body_measurement` (migration 015); export includes it.
- **Milestone 5, muscle heat map (shipped 26 Oct 2026):** a front and back body outline in hand-drawn SVG, each muscle shaded by working sets in four steps (0, 1–4, 5–9, 10+) with a legend. A secondary muscle counts half a set. Tapping a muscle shows its sets and exercises. It replaces the muscle lists on Progress › Training, the finish summary and a past workout, with a chip back to the list.

## UX pass (26 Oct 2026, shipped)

A screen-by-screen review of every flow, graded on what works, what doesn't and what to change, led to nine steps, each shipped on its own:

1. **Health sync you can see.** "Updated 21:42" with Refresh on Today, the health screens and Settings; "Couldn't update · Retry" on failure. A failed or cut-off fetch retries on the next open instead of waiting an hour, and long catch-ups go in 10-day pieces so a cut-off run keeps what arrived. This was why Fitbit data seemed missing.
2. **Today and titles.** The date stays Today's title (what you trained is the italic line beneath). The streak line no longer repeats the flame. An empty weigh-in says "Not weighed in today". Every sub-screen uses one serif `PageHeader`.
3. **Ticked sets.** A ticked set fills its check and tints its row (green for a beat, champagne for a record, ink otherwise); an unticked one is an empty box. Effort (RIR) is rated from the set menu. Editing a past workout hides Previous.
4. **Health screens.** Step through past days with chevrons or a swipe. Charts show each day as a faint dot under a 7-day average, with the period average and fixed score scales. Recovery links to Health Monitor instead of repeating the vitals; sleep stages have four distinct tones.
5. **History.** Grouped by week, cards show records and the note's first line. A past workout lists records one row per set and shows muscles worked and View summary.
6. **Strength.** Progress › Training leads with the estimated 1RM of your three most-trained lifts ("+6 kg over 3M") and adds volume per week. An exercise's history marks each workout's best set and its estimated 1RM.
7. **Settings.** Profile (sex, birth date, height, sleep need) and Gym (bar, plates you have, rest after working sets), which drive the plate line, barbell warm-ups, the rest timer and the sleep score. Migration 014.
8. **Body measurements:** milestone 4 above.
9. **Muscle heat map:** milestone 5 above.

**Considered and not chosen this round:** a workout focus mode (tab bar hidden, one Finish button), recent and frequent exercises first in the picker, drag to reorder, and a shareable summary image.

## Rename to Delta (27 Oct 2026)

The app is now **Delta**: every session a delta to the last. Its mark, "Ghost", is a solid Δ ahead of a dashed outline of the last one, with the tagline "Chase your ghost." The name was chosen after rounds of name and logo exploration around the persona of the relentless, self-made athlete. A quick search found an existing iOS app called "Delta: Workout Tracker Gym Log", and Delta Air Lines and Delta Faucet hold the word, so the name suits a personal app; publishing under it would need a proper trademark check. *(The "Ghost" mark was replaced on 31 Oct 2026 by the Facet, a pyramid in two faces, cobalt and lime; see [Design system](#design-system-lab-30-oct--2-nov-2026).)*

## Google Health, more of it (28 Oct 2026)

Delta read 10 of the Google Health API's roughly 37 readable data types. The target wearable is a **Fitbit Air** (screenless: heart rate, SpO₂, temperature and background AFib alerts; no ECG and no GPS, so VO₂ max comes only from a run tracked with the phone's GPS). Agreed in three phases, each mocked up and approved before it is built:

1. **Sleep timeline (built).** The night stretch by stretch on the Sleep screen, scrubbable, with four facts (fell asleep in, wake-ups and brief stirs, restorative sleep, sleep cycles), stages against your usual night, time in bed and out of bed, and one sentence comparing the night with your usual. Uses data the sync already fetched; migration 016.
2. **Fitbit workouts, energy, scale and a VO₂ max estimate (built).** Workouts Fitbit records appear in My Day and History, with their own screen and Hide; a lifting session Fitbit also recorded shows its heart rate and calories. Transport is dropped (Fitbit auto-detects motorcycle rides). A Fitbit workout of 20+ minutes counts as a streak day. Energy: calories eaten from the Fitbit food log (food tracking left Delta on 20 Oct, so it lives in Fitbit; one reconnect adds the nutrition scope) against Google's calories burned, a 7-day view, and a weekly check against the weight trend. Scale weigh-ins fill days without a typed one. Pulse Age estimates VO₂ max from resting heart rate until Google measures one. Migration 017. Personal heart-rate zones moved to phase 3, since Strain already uses Fitbit's personal zones.
3. **Heart rate matched to sets (not built yet):** heart rate per set and recovery in the rest between, on the session and the finish summary.

Not planned: ECG (the Air has none), AFib alerts (needs a reconnect for one more permission; maybe later), Fitbit's water log.

## Design system: Lab (30 Oct – 2 Nov 2026)

After a short-lived "Atelier" look (cream, sage and burgundy, Bodoni figures; 30–31 Oct), the app moved to **Lab** on 2 Nov: cool graph paper, flat white cards, condensed italic figures, one cobalt for acting and one lime for records. Two themes, **Clinical** (light) and **Lab Night** (dark), follow the phone or a choice in Settings › Appearance. The mark is the **Facet**. A welcome screen shows on every cold open. The health detail screens follow one order: the dial with its name inside, one KPI panel against your 30-day usual (Sleep rated Low, Sufficient or Optimal), a coach card with what drove the number, then details and the trend. The rules live in `DESIGN.md`.

## Rest timer removed (4 Nov 2026)

Ticking a set no longer starts a countdown, and the rest settings left Settings › Gym. Rest is self-paced again, as v1 intended. Session duration stays.

## Food, revisited (9–12 Nov 2026)

Bringing food tracking back into Delta was reconsidered after a review of MyFitnessPal, MacroFactor, Cronometer, HealthifyMe and the Fitbit food log.

- **What was learnt from the removal:** barcode scanning failed about 9 times in 10 because Open Food Facts covers Indian packaged food poorly, and the ingredient and dish library couldn't cover the home-cooked and restaurant meals actually eaten.
- **What a free rebuild could do:** recipes built from the ingredient library, photo and text logging with the free Workers AI model mapped onto that library, and reading nutrition labels with the camera. Home-cooked food could get close to Fitbit; packaged food could not.
- **Why no free route matches Fitbit:** no free database comes close to a commercial one for Indian packaged food. FatSecret's free tier is US data only. The Google Health API can write entries to the Fitbit food log, but it can't search Fitbit's food database or its barcodes.
- **Decision:** zero cost is a hard rule (a few dollars a month at most), and the Fitbit food log already works well, so **food stays in Fitbit**. Delta reads its daily totals and uses them on the Energy screen. A future idea that needs no food database is insight from that log: protein after lifting, late meals against sleep and recovery, intake against burn and the weight trend.

## Activity on Today (15 Nov 2026)

- **Activity card** under Health Monitor: steps against a daily goal and your 30-day usual, Active Zone Minutes for the week against 150, and the week's steps as bars with the goal line. The goal is 10,000 unless set in Settings › Profile (`profile.steps_goal`, migration 018).
- **Tonight:** from 18:00 the coach card shows sleep debt, with its change since Monday, and tonight's bedtimes for 100% and 85% of your need.
- **Body fat** from a Fitbit-linked scale appears on the Weight tile, with its change over about a month.

## Text that fits (29 Nov 2026)

A 360 px audit with the longest real names and values found text overflowing on several screens. Fixed: the finish summary's stats became one strip with smaller units, and its records list each lift at full width with short labels; sleep stages became a 2×2 grid; Edit workout got separate Date, Start and Min fields; "Done" leads My Day's second line; routine names wrap instead of being cut off. **History** became one card per week, headed by its totals, with one line per workout (day, name, volume, a lime dot for records); duration, sets and the note moved to the workout's own screen. `tests/e2e/fit.spec.ts` now fails if text spills out of its box, and `DESIGN.md` has the rules.

## Public release (Dec 2026)

A clean copy of Delta is published as a separate public repository under the PolyForm Noncommercial License 1.0.0, so anyone can run their own copy for noncommercial use. It has a fresh history and no personal details, keys or data: each person deploys on their own free Supabase, Cloudflare and Google Cloud accounts, following the README. The unused food seed data was left out.
