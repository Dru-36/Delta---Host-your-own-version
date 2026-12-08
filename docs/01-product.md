# 1. Product

## In one line

Every session a delta to the last: a training log that tells you, set by set, whether you beat last time, and shows how recovered you are before you start.

The mark, the Facet, is a pyramid in two faces (cobalt and lime). The app was called Protocol until 27 Oct 2026. The Google Cloud project and the Cloudflare Worker still carry the old names.

## Who it's for

One person per deployment: its owner, someone who lifts weights several times a week and may wear a Fitbit. Each person runs their own copy on their own free accounts; a copy has no other users. Sign-in is locked to one Google account.

That single-user constraint drives most of the design:

- Conflicts between devices are settled by "last write wins", which is safe with one person on one phone.
- There's no onboarding funnel, marketing, sharing or social layer.
- Every cost has to be zero, because nobody else is paying for it.

## The problems it solves

| Problem | How Delta answers it |
|---|---|
| A notebook or generic app makes logging a set slow and doesn't say whether it was better | Each set row shows last time's value. One tap repeats it. Better sets are washed cobalt and records lime, as you tick them. |
| Knowing what to lift next time | Each exercise follows a progression rule (double, linear or off) and shows the numbers to beat, with one sentence on why. |
| Consistency slips without anyone noticing | A daily streak that counts training *and* planned rest, with monthly freezes so one bad week doesn't reset it. |
| Training and recovery live in separate apps | Fitbit sleep, HRV, resting heart rate and heart-rate zones come in through the Google Health API and are scored on the phone as Recovery, Sleep and Strain dials. |
| Bad gym signal | Everything works offline. The phone is the source of truth; the cloud is a backup and a second device. |
| Losing data | Every row syncs to Postgres. Deletes are soft and recoverable for 30 days. A full JSON or CSV export is one tap. |

## Product principles

1. **Logging must cost less than not logging.** The success measures are in taps: one tap for a set that repeats last time; three or fewer plus typing for a changed set.
2. **The set is the product.** Screens exist to get a weight and a rep down and say whether it beat last time.
3. **Record and report; don't prescribe.** The app suggests the next target and flags a stall, but you decide. No auto-generated workouts.
4. **Never invent numbers.** Seed data is copied from named sources by scripts, never typed or estimated. Health scores say "calibrating" rather than guess.
5. **Scores are computed, never stored.** Only what you entered and what Fitbit measured is stored. Streaks, records, recovery and trends are recalculated from those rows, so a fix to a formula fixes all history.
6. **Zero cost is a hard rule.** Supabase, Cloudflare and Google Cloud are used on free tiers with no payment method attached. Hitting a limit pauses syncing; it can never bill. A feature that needs a paid service is out unless it costs only a few dollars a month.
7. **Private by default.** One account, row-level security on every table, no analytics, no third-party trackers. The Google refresh token never leaves the Worker.

## What Delta does today

### Training
- **Exercise library** of about 150 seeded exercises (name, primary and secondary muscles, equipment, tracking type), plus your own.
- **Routines:** up to 10 active templates, each an ordered list of exercises with planned sets, optional weekdays, supersets and a progression rule per exercise.
- **Live session:** start from a routine or empty, add, swap, reorder and remove exercises freely without changing the routine. Each set shows Previous. A numeric keypad with ±2.5 kg and ±1 rep steps. Set types (normal, warm-up, drop, failure), effort as reps in reserve, notes per exercise and per workout. Plate maths per side and barbell warm-up ramps.
- **Records** flagged as you tick: Heaviest, Best 1RM (Epley), Most reps, Best volume; Longest and Furthest for cardio.
- **Finish summary:** duration, volume, working sets, change since the comparable last session, records, best set per exercise, a muscle heat map, and an offer to update the routine with today's changes.
- **History** grouped by week; edit or delete past sessions; per-exercise charts of estimated 1RM, top set and volume.
- **Fitbit workouts** that the watch recorded appear alongside your own, with heart rate, zones and calories. A lifting session Fitbit also saw shows its heart rate.

### Consistency
- **Daily streak:** a day counts if you trained (in Delta, or a Fitbit workout of 20+ minutes), marked a rest day (up to 2 per Monday–Sunday week), or a freeze covered it (2 per calendar month). Today never breaks the streak until midnight.

### Body
- **Weigh-ins** with a smoothed trend weight and 7-day change. Days without a typed weight are filled from a Fitbit-connected scale.
- **Body measurements** at 11 sites in cm, with charts and waist change beside weight change.

### Health (from Fitbit through Google Health)
- **Recovery** (0–100%) with its drivers, **Sleep** (against your sleep need, with stages, a night timeline, regularity and a bedtime planner) and **Strain** (0–21, with a daily target band).
- **Health Monitor:** how many of five vitals are inside your normal range.
- **Energy:** calories eaten (from the Fitbit food log) against calories burned, by day and by week, checked against your weight trend.
- **Fitness level** (VO₂ max against age and sex norms) and **Pulse Age**, an estimate of age from your vitals.

### Progress
- **Training:** strength headline for your three most-trained lifts, workouts and volume per week, muscle heat map, recent PRs, per-lift charts.
- **Body:** weight and measurement charts.
- **Health:** trend charts for every score.

### Your data
- Light, dark or system theme. Export everything as JSON or a zip of CSVs. Recently deleted, with restore, for 30 days.

## Out of scope, and why

| Not built | Why |
|---|---|
| Food diary inside Delta | Built (Oct 2026) and removed on 20 Oct 2026. Free food databases, Open Food Facts especially, cover Indian packaged food poorly, so barcode lookups mostly failed. The Fitbit food log works well and Delta reads its totals. Revisited 9–12 Nov 2026: no free source matches Fitbit's database, so food stays in Fitbit. |
| Rest timer | Shipped in the "coach" update, then removed in Nov 2026. Rest is self-paced. |
| Stress Monitor, Energy Bank | Need Fitbit's minute-by-minute heart rate (~37,000 readings a day), which doesn't fit the free Worker tier. |
| Fitbit's own Sleep Score and Readiness | Not available from Google's API. Delta's Recovery is its own score, labelled as such. |
| Reminders and notifications | The owner said no. |
| Social, sharing, coaching, marketplace | Single user. |
| iPhone, tablet, desktop layouts | Built for Chrome on Android, portrait, from 360 px wide. |
| ECG, AFib alerts | The Fitbit Air has no ECG. AFib alerts need an extra permission; maybe later. |

## How it got here

| Date (2026) | What shipped |
|---|---|
| 4 Oct | PRD. Milestones 1–2: offline-first foundation, sync, workout logger, set types, supersets, PRs, charts. |
| 4–6 Oct | Milestones 3–5: food library, recipes and diary; barcode scanning; adaptive maintenance, Today dashboard, Progress, export. |
| 6 Oct | v2 roadmap: goals (cut, maintain, gain), AI meal logging by text, 351 built-in Indian dishes, UX pass for faster food logging. The "coach" layer: rest timer, suggested next weights, plates, warm-ups. |
| 20 Oct | Food tracking removed; calories move to Fitbit. |
| 26 Oct | Plan "Hevy parity, streak and Fitbit". Daily streak, finish summary, Google Health connection with Recovery, Sleep and Strain, body measurements, muscle heat map. Then a nine-step UX pass. |
| 27 Oct | Renamed from Protocol to Delta. |
| 28 Oct onward | More Google Health: sleep timeline; Fitbit workouts, energy, food log totals, scale weigh-ins, VO₂ max estimate. |
| Nov | "Lab" design system (Clinical and Lab Night themes); health screens reordered dial → KPIs → coach card → detail → trend; rest timer removed. |

## How success is measured

From the PRD, still the bar for the training side:

| Area | Measure | Target |
|---|---|---|
| Set logging | Taps to log a set that repeats last session | 1 |
| Set logging | Taps to log a changed set | 3 or fewer, plus typing |
| Offline | Features usable with no connection | All except sign-in and the Google Health fetch |
| Start-up | Icon tap to usable screen, repeat visit | Under 2 seconds |
| Health | Last night's sleep, HRV and resting HR | Match the Fitbit app, give or take rounding |
| Cost | Monthly bill | $0 |

## Open ideas, not committed

- **Heart rate matched to sets:** heart rate per set and recovery during rest, on the session and the summary (phase 3 of the Google Health work).
- **Journal impact:** next-day recovery after days with and without something, including training ("after leg days, recovery averages 8 lower").
- **Food insight from the Fitbit log:** protein after lifting, late meals against sleep and recovery, intake against burn and weight trend. No food database needed.
- Considered and not chosen: workout focus mode, recent-first exercise picker, drag to reorder, shareable summary image.
