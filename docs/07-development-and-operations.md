# 7. Development and operations

## Project layout

```
src/
  app/          Shell: App, router, tab dock, Resume bar, undo toast, sync indicator, theme, Welcome
  auth/         Supabase client, owner-locked Google sign-in, offline user cache
  components/   Shared UI: Dial, Sheet, NumericKeypad, PageHeader, MuscleMap, icons, ui.ts class strings
  db/           Dexie schema (db.ts), row types (types.ts), repo (the only writer), seed, local-row claim
  domain/       Pure, tested logic: dates, streak, workout/, body/, health/, config.ts
  features/     One folder per area: today, workout, body, health, progress, settings
                Each has screens (*.tsx), queries.ts (reads) and ops.ts (writes through repo)
  sync/         Sync engine, merge, Supabase remote, numeric normalisation
worker/         Cloudflare Worker: routing, owner check, Google Health OAuth and fetch, meal parser
supabase/migrations/   Numbered SQL, applied in order
scripts/        Seed builders (exercises, foods, dishes) and icon rasteriser
seed/           Generated seed data and review pages
tests/e2e/      Playwright specs
public/         Icons and the static privacy page
docs/           These documents
```

Conventions:
- Screens read with `useLiveQuery` and write through their feature's `ops.ts`, never directly to Dexie.
- Logic goes in `src/domain` as a pure function with a test; screens only format.
- Constants go in a config file. Formats (durations, dates) come from `src/features/workout/format.ts`.
- Visual rules are in [`DESIGN.md`](../DESIGN.md). Check every screen at 360 px and in both themes.

## Set-up

```sh
npm install
npm run dev        # http://localhost:5173
```

**Without a `.env`, the app runs in local-only mode:** no sign-in, no sync, everything stored on the device. That's enough for most UI work.

To connect to Supabase, copy `.env.example` to `.env`:

| Variable | Value |
|---|---|
| `VITE_SUPABASE_URL` | `https://<your-project>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | The project's publishable key |
| `VITE_OWNER_EMAIL` | The owner's Google account email |

`VITE_*` values are baked into the build, so a deploy uses whatever `.env` holds on the machine that builds it.

**Running the Worker locally:** plain `npm run dev` has no `/api`. Put `SUPABASE_URL` and `SUPABASE_ANON_KEY` in `.dev.vars` (gitignored), then `npm run build && npx wrangler dev`. This serves the app and the Worker together. The Google Health endpoints also need the client secret and token key there.

## Scripts

| Command | Does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Type-check (`tsc -b`) and build to `dist/` |
| `npm test` | All Vitest unit tests once |
| `npm run test:watch` | Vitest in watch mode |
| `npm run e2e` | Builds a local-only bundle to `dist-e2e/`, serves it on port 4173, runs Playwright |
| `npm run lint` | ESLint |
| `npm run deploy` | Build, then `wrangler deploy` |
| `node scripts/build-exercise-seed.ts` | Rebuilds `seed/exercises.json` |
| `node scripts/build-food-seed.ts`, `build-dish-seed.ts` | Rebuild the dormant food seeds and their review pages |

## Testing

| Layer | Where | What it covers |
|---|---|---|
| Unit | `src/**/*.test.ts`, `worker/**/*.test.ts` (51 files) | Every domain formula with worked examples; sync push, pull, merge and rejection against a fake remote; repo transactions on fake IndexedDB; Worker handlers, OAuth and the Google response mapping (built from recorded real responses); export completeness. |
| End to end | `tests/e2e/*.spec.ts` (13 specs) | The main flows in a local-only build at two phone sizes: 360 × 800 and the S24 FE's 412 × 915, dark theme. Never touches the real Supabase project. |

A change ships only when type-check, lint, unit tests and Playwright all pass.

## Deploying

```mermaid
flowchart LR
  A[Commit] --> B{Adds a migration?}
  B -->|yes| C[Apply it in the Supabase SQL editor first]
  B -->|no| D[npm run deploy]
  C --> D
  D --> E[Cloudflare serves dist/ and the Worker]
  E --> F[Phones pick up the new service worker on next open]
```

1. **Migrations first.** If the commit adds a file to `supabase/migrations/`, run it in the Supabase SQL editor before deploying. Otherwise the server refuses rows with the new column and they wait in the outbox. Migrations are applied by hand in the SQL editor.
2. `npm run deploy` builds with the local `.env` and uploads `dist/` plus the Worker.
3. The PWA auto-updates: the next time the app opens, the new service worker takes over.

## Secrets and configuration

| Name | Where | Notes |
|---|---|---|
| `OWNER_EMAIL`, `GOOGLE_HEALTH_CLIENT_ID` | `wrangler.jsonc` vars | Public |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Worker secrets | For the owner check |
| `GOOGLE_HEALTH_CLIENT_SECRET` | Worker secret | `npx wrangler secret put …` and paste at the prompt, never on the command line |
| `HEALTH_TOKEN_KEY` | Worker secret | AES-GCM key: `openssl rand -base64 32 \| tr -d '\n' \| npx wrangler secret put HEALTH_TOKEN_KEY`. Changing it, or the client secret, means reconnecting Google Health. |
| KV namespace `HEALTH` | `wrangler.jsonc` | Holds `google:refresh` and `oauth:<state>` |
| Supabase database password and CLI token | Your password manager | Never commit them or paste them on a command line |

## Google Cloud set-up

Your project: Google Health API enabled; OAuth consent screen External and **In production** (Testing would expire refresh tokens after 7 days); unverified, so connecting shows a one-time warning. Web client redirect URI: `https://<your-worker>.workers.dev/api/health/callback`. Scopes: sleep, health metrics and measurements, activity and fitness, nutrition, all read-only. The privacy policy at `/privacy` is linked from the consent screen.

## Staying free

| Risk | Guard |
|---|---|
| Supabase pauses an idle free project after a week | `.github/workflows/keepalive.yml` calls `keepalive()` Mondays and Thursdays at 06:17 UTC. If it ever pauses, restore it from the dashboard (possible for a year); the app keeps working offline meanwhile. |
| No backups on the free plan | Settings › Export your data, now and then. |
| Worker CPU limit (10 ms) | Scoring runs on the phone; the Worker only fetches and reshapes. |
| Google rate limit (5/s) | Calls spaced 250 ms apart. |
| Surprise bills | No payment method on Supabase, Cloudflare or Google Cloud. |

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Sync indicator shows changes waiting that never clear | A migration wasn't applied, so the server refuses a column | Apply the migration, then use the retry button Settings shows for refused changes |
| "Couldn't update · Retry" on health | Google token expired or revoked, or Google is down | Retry; if it persists, Settings › Google Health › reconnect |
| Energy shows burned but no eaten | The grant predates the nutrition scope | Reconnect Google Health once |
| Fitbit data from last night is missing | Fitbit hadn't synced from the watch yet | It refetches the last 3 days every run; pull to refresh later |
| Recovery says "Calibrating" | Fewer than 7 accepted HRV nights | Wait; it counts down on the dial |
| Sign-in bounces with "private to its owner" | Signed in with a different Google account | Use the owner's account |
| `/api/*` returns 404 locally | Running `npm run dev` | Use `npm run build && npx wrangler dev` |

## Keeping these docs current

When a change alters behaviour, update the matching chapter in the same commit. The usual pairs:

| You changed | Update |
|---|---|
| A route or screen | [User flows](02-user-flows.md) |
| A table, column or migration | [Data model](04-data-model.md) |
| A formula or constant | [Domain logic](06-domain-logic.md) |
| A dependency or service | [Tech stack](05-tech-stack.md) |
| Scope or a product decision | [Product](01-product.md) and the PRD's decision log |
| Visual rules | [`DESIGN.md`](../DESIGN.md) |
