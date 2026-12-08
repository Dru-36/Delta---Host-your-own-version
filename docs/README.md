# Delta documentation

Delta is a personal, phone-only training log. It records every set you lift, compares it with last time, keeps a daily streak, and puts your Fitbit sleep, recovery and strain next to your training. It is an installable web app (PWA) that works fully offline, syncs to the cloud in the background, and runs entirely on free tiers.

These docs describe Delta as of its first public release (December 2026). Where an older planning document disagrees with the code, the code wins, and the difference is listed under [Known drift](#known-drift) below.

## Reading order

| # | Document | What it answers | Read it if you are… |
|---|---|---|---|
| 1 | [Product](01-product.md) | What Delta is for, who it serves, what's in and out, how it got here | Anyone, first |
| 2 | [User flows](02-user-flows.md) | Every screen and the paths between them | Designing or testing a feature |
| 3 | [Architecture](03-architecture.md) | How the pieces fit: phone, sync, Supabase, the Worker, Google Health | Changing anything that stores or moves data |
| 4 | [Data model](04-data-model.md) | Every table, its fields and the rules all rows follow | Adding a field, a table or a migration |
| 5 | [Tech stack](05-tech-stack.md) | Each library and service, and why it was chosen | Adding a dependency or upgrading |
| 6 | [Domain logic](06-domain-logic.md) | The formulas: streak, progression, records, health scores, energy | Changing a number the app shows |
| 7 | [Development and operations](07-development-and-operations.md) | Set-up, tests, deploys, migrations, secrets, staying free | Running, shipping or fixing Delta |

The visual design system lives in [`DESIGN.md`](../DESIGN.md) at the repo root and is not repeated here.

## Other sources

| File | Status |
|---|---|
| [`PRD Personal Workout and Nutrition Tracker.md`](../PRD%20Personal%20Workout%20and%20Nutrition%20Tracker.md) | The original v1 requirements (4 Oct 2026), with a current status section and the decision log since. Still the record of *why*, including why food tracking was removed. |
| [`PLAN Hevy parity, streak and Fitbit.md`](../PLAN%20Hevy%20parity,%20streak%20and%20Fitbit.md) | The 26 Oct 2026 milestone plan. All five milestones have shipped. |
| [`DESIGN.md`](../DESIGN.md) | The "Lab" design system: tokens, type, components, screen roles. |
| [`README.md`](../README.md) | Quick start, deploy, and operational notes. |
| [`NOTICE`](../NOTICE) | Credits for the health scoring ported from Pulse (PolyForm Noncommercial). |

## Known drift

Things in older documents, or left in the code, that no longer match what Delta does. None of them break anything.

| Where | What it says | What's true now |
|---|---|---|
| `DESIGN.md` (Rest bar, tab dock, Settings) | A rest bar counts down between sets; Settings › Gym has rest times | The rest timer was removed in Nov 2026. Session duration stays. |
| `profile` table | `rest_default_s`, `rest_barbell_s` columns | Still in the schema, no longer read. |
| Code | `food_item`, `food_unit`, `recipe`, `recipe_ingredient`, `diary_entry` tables; `POST /api/meal-parse` | Dormant. Kept so the module can return. `/food` routes redirect to Today. |
| Code | `target` table, adaptive maintenance in `src/domain/body/maintenance.ts` | Dormant. No screen sets a goal any more; the weigh-in card and Energy screen reuse the trend-weight maths. |
