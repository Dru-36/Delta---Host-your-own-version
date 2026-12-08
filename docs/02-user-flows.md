# 2. User flows

## Navigation map

Three tabs sit in a floating dock at the bottom: **Today**, **Workout** and **Progress**. Settings opens from Today's top bar. A pushed screen keeps the tab it came from highlighted. Routes are defined in [`src/app/router.tsx`](../src/app/router.tsx).

```mermaid
flowchart TD
  Today["Today /"] --> Settings["Settings /settings"]
  Today --> Recovery["Recovery /health/recovery"]
  Today --> Sleep["Sleep /health/sleep"]
  Today --> Strain["Strain /health/strain"]
  Today --> Monitor["Health Monitor /health/monitor"]
  Today --> Energy["Energy /health/energy"]
  Today --> Body["Body /body/weight"]
  Today --> Session
  Settings --> Deleted["Recently deleted /settings/deleted"]

  Workout["Workout /workout"] --> Routine["Routine editor /workout/routines/:id"]
  Workout --> Library["Exercises /workout/exercises"]
  Library --> ExDetail["Exercise /workout/exercises/:id"]
  Library --> ExForm["New or edit exercise"]
  Workout --> History["History /workout/history"]
  History --> Detail["Session detail /workout/history/:id"]
  History --> Fitbit["Fitbit workout /workout/fitbit/:id"]
  Detail --> Summary
  Detail --> Edit["Edit session /workout/history/:id/edit"]
  Workout --> Session["Live session /workout/session"]
  Routine --> Session
  Session --> Summary["Finish summary /workout/history/:id/summary"]

  Progress["Progress /progress"] --> Age["Pulse Age /health/age"]
  Progress --> ExDetail
```

`/food` and anything under it redirect to Today. They're left over from the removed food module.

Things that float above every screen:
- **Resume bar** (cobalt, above the dock) while a workout is running, with elapsed time. Tapping it returns to the session.
- **Undo toast** for 7 seconds after anything reversible: a delete, a rest day, a cleared value.
- **Sync indicator:** synced, syncing, or the number of changes waiting.

## Flow 1: Opening the app

```mermaid
sequenceDiagram
  participant U as You
  participant A as App
  participant L as Local DB (IndexedDB)
  participant S as Supabase
  participant W as Worker
  U->>A: Tap the icon
  A->>A: Welcome screen (3.2 s, tap to skip)
  A->>A: Restore cached user (works offline)
  A->>L: Seed exercise library if empty
  A->>S: Sync: push outbox, then pull changes
  A->>W: Fetch missing health days
  W-->>A: Daily Fitbit data
  A->>L: Save health rows (queued for sync)
  A->>U: Today
```

- **First time:** the sign-in screen offers Google only. Signing in with any account other than the owner's signs you straight back out with "This app is private to its owner."
- **Offline:** the last signed-in user is cached, so the app opens signed in. Everything reads from the phone. Sync and health fetch wait for a connection.
- **Local-only mode:** a build without Supabase settings skips sign-in entirely and stores everything on the device. Rows made this way move to your account on first real sign-in.

## Flow 2: The daily check on Today

Today has no title. Its top bar shows who you are and which day it is, with the streak flame and count. Top to bottom:

1. **Three dials:** Sleep (% of your sleep need), Recovery (0–100%, coloured by band, "Calibrating · 3 of 7 nights" at first), Strain (0–21, with today's target band). Tap one for its screen.
2. **Coach card:** before 18:00, one sentence from Recovery and Strain, for example "Recovered. Aim for 10–13 strain; go for the top set." From 18:00 it becomes **Tonight**: tonight's bedtime in one sentence, then two wells: **Sleep debt** (with its change since Monday) and **Bedtime** (with the time for 85%). It links to Sleep.
3. **Health Monitor row:** "5 of 5 vitals in range".
4. **Activity:** steps against your daily goal (10,000 unless set in Settings › Profile) and your 30-day usual; Active Zone Minutes this week against 150; a Monday–Sunday bar chart of steps with the goal line. Met days fill cobalt (lime in dark). Shows "Updated HH:MM" for today. Hidden until Fitbit has sent steps.
5. **My Day:** the week strip (trained days filled, rest days dashed, today outlined), today's workouts (yours and Fitbit's), your routines with Start, and Start without a routine.
6. **Energy and Weight tiles.** The Weight tile adds **body fat** from a Fitbit-linked scale when there's a reading in the last 30 days, with its change over about a month.

Actions:
- **Pull down** to refresh health data. "Updated 21:42" shows when it last worked; "Couldn't update · Retry" when it didn't.
- **Switch day** from the top bar to view or edit any past day. A future day says "That day has not happened yet."
- **Rest today** (when you haven't trained) marks a rest day; it becomes "Resting today" with Undo. Once the week's two rest days are used, it says so instead.

## Flow 3: Logging a workout

```mermaid
flowchart LR
  A[Today or Workout] -->|Start routine / Start empty| B[Live session]
  B --> C{For each set}
  C -->|Tap tick on empty row| D[Fills last time's values, marks done]
  C -->|Tap kg or reps| E[Keypad: type or ±2.5 kg / ±1 rep]
  E --> D
  D -->|Record?| F[Lime record banner]
  D --> C
  B -->|Finish| G[Unticked sets dropped]
  G --> H[Finish summary]
  H -->|Routine changed| I[Update the routine? card]
  H -->|Done| J[Today]
  B -->|Discard| K[Workout discarded, Undo]
```

**On the session screen** ([`SessionScreen.tsx`](../src/features/workout/SessionScreen.tsx)):
- The header shows the routine name, elapsed time, "9 of 22 sets · 3,240 kg", and Finish.
- A volume bar compares this session's volume with last time's.
- Each exercise card shows a "Last" line, the coach sentence (the targets to beat and why), then a grid of Set, Previous, kg, Reps and the tick.
- **Tick an empty row** to repeat last time in one tap. **Tap a cell** to open the keypad, which keeps the set visible behind it. New sets copy the set above.
- **Tap the set number** to change its type (warm-up, drop, failure). The set menu also rates **effort** as reps in reserve.
- **Exercise menu:** swap, remove, move up or down, superset with the next exercise, add a note.
- Barbell lifts show **plates per side** and an **empty-bar warm-up** ramp.
- **Results while you tick:** a better set washes cobalt, a record washes lime with a banner ("Best 1RM"), a matched set gets a grey tick.
- The session survives closing the app or restarting the phone. Elapsed time comes from the stored start time.
- Only one workout can run at a time ("Another workout is in progress").

**The finish summary** lists, in order: routine name, date and streak day; duration, volume and working sets; "Since last time" (volume and duration up, level or down); records; each exercise's best set against last time's; the muscle heat map. If the session differed from its routine, a card asks whether to update the routine with today's changes or keep it as it was.

## Flow 4: Building a routine

Workout tab → **New routine** (or open one) → name it, pick weekdays (optional, only drives Today's suggestion), add exercises from the picker, set planned sets with type, reps or rep range and optional weight, group supersets, and choose each lift's **progression**:

| Rule | What it does |
|---|---|
| Double progression (default) | Add a rep each session. When every set reaches the top of the range, add weight and go back to the bottom. |
| Linear progression | Same reps every session. Hit them on every set and the weight goes up; miss one and it stays. |
| No progression | Targets stay at what you did last time. |

Routines can be duplicated, archived, hidden, moved up or down, or deleted. At most 10 can be active.

## Flow 5: History and editing

Workout → **History** shows one card per week, headed by its totals ("3 workouts · 39.9 t · 9 records"). Each workout is one line: the day, its name, its volume (or "Fitbit · 42 min" for a Fitbit-only workout), and a lime dot when it set records. Duration, sets, heart rate and the note are on the workout's own screen.

- **Session detail:** records one row per set, muscles worked, effort, and View summary. From here: **Edit** (the same session screen, without Previous) or **Delete** (soft, with Undo).
- **Fitbit workout:** heart rate, zones and calories. **Hide** removes it from History and the streak.
- **Exercise detail** (from the library or Progress): full set history with each workout's best set marked, and charts of estimated 1RM, top set and volume over 1M, 3M, 1Y or All.

## Flow 6: Body

Today's **Weight** tile → **Body** screen.

- **Weigh in:** one weight per day in kg. The trend line smooths out water swings. A missed day doesn't break the trend, and a Fitbit-connected scale fills days you didn't type.
- **Add measurements:** one sheet with 11 sites (waist, chest, hips, neck, shoulders, left and right arm, thigh and calf). Your last reading per site shows as grey placeholder text, so only what you actually measured is saved.
- Each day is a card you can correct or clear, with Undo.

## Flow 7: Connecting Fitbit (Google Health)

```mermaid
sequenceDiagram
  participant U as You
  participant A as App (Settings)
  participant W as Worker
  participant G as Google
  U->>A: Settings › Google Health › Connect
  A->>W: POST /api/health/connect (Supabase token)
  W->>W: Check you're the owner; save PKCE state in KV for 10 min
  W-->>A: Google consent URL
  A->>G: Open consent ("unverified app" warning once)
  U->>G: Allow
  G->>W: GET /api/health/callback?code&state
  W->>G: Exchange code for tokens
  W->>W: Encrypt refresh token (AES-GCM) into KV
  W-->>A: Redirect back to Settings, connected
```

- **Disconnect** revokes the token at Google and deletes it from KV.
- The **Fitbit food log** needs one more permission. Until you reconnect, Settings shows the food log as not allowed and Energy shows burned calories only.
- After connecting, the first fetch pulls 30 days. Later fetches take the missing days plus the last 3, because Fitbit data arrives late.

## Flow 8: Reading a health measure

Tap a dial on Today, or a tile, to open its screen. Recovery, Sleep and Strain share one layout:

1. The dial with its name inside.
2. One KPI panel against your 30-day usual (Sleep is rated Low, Sufficient or Optimal).
3. A coach card with what drove today's number.
4. Details, then a 30-day trend.

Step through past days with the chevrons in the header, or swipe. Data more than a day old is flagged as stale; today's strain is labelled partial.

| Screen | What's specific to it |
|---|---|
| Recovery | Drivers ("HRV below your usual: −11"), the five vitals against your ranges |
| Sleep | Stages against your usual night, the scrubbable night timeline, regularity; More detail folds in the extra facts and tonight's bedtimes for 100%, 85% and 70% |
| Strain | The target band, time in each heart-rate zone, today's lifting session |
| Health Monitor | Each vital in or out of its range |
| Energy | Eaten against burned for the day and the last 7 days, burned split into resting, workouts and other, kcal by meal, and a weekly check of the calorie balance against the weight trend |
| Pulse Age | Estimated age from vitals, weekly, with what moves it |

## Flow 9: Progress

Three segments:
- **Training:** the estimated 1RM change for your three most-trained lifts ("+6 kg over 3M"), workouts per week, volume per week, the muscle heat map for the selected week (tap a muscle for its sets), recent PRs, and a per-lift chart.
- **Body:** weight and each measurement site over time, with Add measurements.
- **Health:** trend charts for every score, Fitness level and Pulse Age.

Every chart has a Table toggle.

## Flow 10: Settings and your data

- **Appearance:** System, Light (Clinical) or Dark (Lab Night).
- **Profile:** sex, birth date, height, sleep need, daily steps goal. These drive the sleep score, Fitness level, Pulse Age and the Activity card. An empty steps goal means 10,000; it accepts 1,000–100,000.
- **Gym:** bar weight and the plates you have, for the plate line and warm-ups.
- **Google Health:** connection status, Connect, Disconnect, last update.
- **Export your data:** JSON, or a zip of CSVs, of every table.
- **Recently deleted:** anything deleted in the last 30 days, with Restore. After 30 days it's purged on the phone and the server.
- **Refused changes:** if the server refused any rows, Settings says so with a button to retry them.
- **Sign out.**

## Offline behaviour, across all flows

| Works offline | Needs a connection |
|---|---|
| Logging, editing and deleting workouts, routines, exercises, weigh-ins, measurements, rest days | First sign-in |
| Every chart, score and history screen (from stored data) | Fetching new Fitbit data |
| Export | Connecting or disconnecting Google Health |
| Opening the app (service worker caches it) | Syncing to the cloud (queued until back online) |
