# Delta

A personal, offline-first training log you install on your phone. Every set is compared with last time as you log it, a daily streak counts training and planned rest, and, if you wear a Fitbit, your sleep, recovery and strain sit next to your training.

Delta is built for **one person per deployment**. You run your own copy, on your own free accounts, and nobody else's data ever touches yours. It costs nothing to run: every service it uses has a free tier, and none of them needs a payment method.

Full documentation is in [`docs/`](docs/README.md): product, user flows, architecture, data model, tech stack, the formulas behind every number, and operations.

## What it does

- **Workouts:** your routines, live sessions with last time's values, set types, supersets, effort (RIR), plate maths and warm-ups, progression targets, records as you tick them, a finish summary and a muscle heat map.
- **Streak:** a day counts if you trained or planned rest (up to 2 a week), with 2 freezes a month.
- **Body:** weigh-ins with a trend line, and body measurements.
- **Health (optional, Fitbit through the Google Health API):** Recovery, Sleep and Strain dials, Health Monitor, energy in and out, steps and Active Zone Minutes, Fitness level and Pulse Age.
- **Your data:** works with no connection, syncs in the background, exports to JSON or CSV, and deletes are recoverable for 30 days.

Built for Chrome on Android, portrait, from 360 px wide.

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE). Use it, change it and share it for any noncommercial purpose. Selling it, or a service built on it, is not allowed. The health scoring in `src/domain/health/` is derived from [Pulse](https://github.com/adityaongit/pulse) under the same licence; see [`NOTICE`](NOTICE).

## Try it locally

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest
npm run e2e        # Playwright in phone viewports (builds first)
npm run lint
```

Without a `.env` the app runs in **local-only mode**: everything works and is stored on the device, but there is no sign-in or sync. Rows created this way move to your account on first sign-in.

## Deploy your own

You need free accounts at [Supabase](https://supabase.com), [Cloudflare](https://cloudflare.com) and, for sign-in and Fitbit, [Google Cloud](https://console.cloud.google.com). Check each one's current free-tier terms when you set up, and don't add a payment method: then hitting a limit can only pause something, never bill you.

### 1. Supabase (database and sign-in)

1. Create a project.
2. In the SQL editor, run every file in `supabase/migrations/` in order. The first enables `pg_cron`.
3. **Auth › Providers › Google:** enable it with a Google OAuth web client (step 2 below). Turn off every other provider.
4. **Auth › URL configuration:** add your deployed URL and `http://localhost:5173` as redirect URLs.
5. Copy `.env.example` to `.env` and fill in the project URL, the publishable (anon) key and your email.
6. Sign in once, then turn off **Auth › Allow new users to sign up**. The app also signs out any account whose email isn't `VITE_OWNER_EMAIL`, and row-level security limits every table to its owner.

### 2. Google Cloud (sign-in, and Fitbit if you want it)

1. Create a project and an **OAuth web client**. Add Supabase's Google callback URL as an authorised redirect URI for sign-in.
2. For Fitbit: enable the **Google Health API**, set the consent screen to External and **In production** (Testing makes refresh tokens expire after 7 days), and add the scopes `googlehealth.sleep.readonly`, `googlehealth.health_metrics_and_measurements.readonly`, `googlehealth.activity_and_fitness.readonly` and `googlehealth.nutrition.readonly`. Add `https://<your-worker>.workers.dev/api/health/callback` as a redirect URI. An unverified app shows a one-time warning when you connect.

### 3. Cloudflare (hosting and the Worker)

1. `npx wrangler login`
2. `npx wrangler kv namespace create HEALTH`, then put the id, your email and your Google client ID into `wrangler.jsonc` (the three `YOUR_…` values). Change `name` if you like; it becomes part of your address.
3. Set the Worker secrets. Paste each value at the prompt, never on the command line:
   ```sh
   npx wrangler secret put SUPABASE_URL                  # your VITE_SUPABASE_URL
   npx wrangler secret put SUPABASE_ANON_KEY             # your VITE_SUPABASE_ANON_KEY
   npx wrangler secret put GOOGLE_HEALTH_CLIENT_SECRET   # only for Fitbit
   openssl rand -base64 32 | tr -d '\n' | npx wrangler secret put HEALTH_TOKEN_KEY
   ```
4. `npm run deploy`, then open the address it prints on your phone and add it to the home screen.

### 4. Keep the free database awake

Free Supabase projects pause after a week without activity. `.github/workflows/keepalive.yml` pings yours twice a week once you add two repository secrets on GitHub: `SUPABASE_URL` and `SUPABASE_KEY` (the publishable key).

## Updating

- **Migrations before deploys.** When an update adds a file to `supabase/migrations/`, run it in the SQL editor *before* deploying. Until the column or table exists, the server refuses those rows and sync waits.
- `VITE_*` values are baked in at build time from your local `.env`.

## How data flows

- Screens read and write only IndexedDB (Dexie), through `src/db/repo.ts`. Each write and its outbox entry commit in one transaction.
- `src/sync/engine.ts` pushes the outbox to Supabase, then pulls rows whose server `synced_at` is newer than the last pull. Last write wins on `updated_at`.
- Sync runs on app open, on returning to the app, when the connection comes back, and 3 s after any write.
- The server has no foreign keys between tables. The phone enforces references, so a push can never get stuck on ordering.
- All tunable constants live in `src/domain/config.ts` and `src/domain/health/config.ts`.

## Google Health (Fitbit)

Settings › Google Health connects your Fitbit data through Google's Health API. Code: `worker/health.ts`, `worker/healthMap.ts`, `src/features/health/`, scoring in `src/domain/health/`.

- **Connect.** `POST /api/health/connect` (owner only) returns Google's consent URL with PKCE and a single-use state kept 10 minutes in KV. Google redirects to `/api/health/callback`, which stores the refresh token AES-GCM-encrypted in KV. The token never reaches the app, the database or logs. Disconnect revokes it and deletes the key.
- **Data.** On app open, on return to the foreground and on Refresh, the app asks `GET /api/health/days` for missing dates: 30 days on the first run, and always the last 3 because Fitbit data arrives late. The Worker fetches each data type once, 250 ms apart, and returns rows trimmed to the `health_day` and `fitbit_workout` columns. They sync like everything else.
- **Scores** are computed on the phone and never stored.
- **Zero cost.** The minute-by-minute heart-rate stream is never fetched; Strain uses Google's daily time in heart-rate zones, so the Worker stays within the free plan's CPU limit.

## AI meal logging (Worker, unused)

`POST /api/meal-parse` sends a meal description to Llama 4 Scout on Cloudflare Workers AI's free allowance and returns a list of foods and portions. Nothing in the app calls it now; it's kept for a future food module. The model never supplies nutrition values.

## Seed data

The exercise library (`seed/exercises.json`) is built by `scripts/build-exercise-seed.ts` from [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (The Unlicense, public domain).

## Staying on the free tier

- **Backups.** The free Supabase plan has none. Use **Settings › Export your data** now and then.
- **Pausing.** See step 4. A paused project can be restored from the Supabase dashboard; the app keeps working offline meanwhile.
- **Cloudflare free plan.** 100,000 requests a day and 10 ms of CPU per request; KV allows 1,000 writes a day. One person uses a few dozen requests a day.
- **No payment methods** on Supabase, Cloudflare or Google Cloud.
