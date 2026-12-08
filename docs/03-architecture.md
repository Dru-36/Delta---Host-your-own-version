# 3. Architecture

## The shape of the system

Delta is a **local-first** app. The phone holds the real data and every screen reads and writes only the phone. The cloud has two jobs: Supabase keeps a synced copy, and a small Cloudflare Worker talks to Google on the phone's behalf.

```mermaid
flowchart LR
  subgraph Phone["Phone: installed PWA (Chrome on Android)"]
    UI["React screens"] --> Repo["repo.ts: every write"]
    UI -->|useLiveQuery| IDB[("IndexedDB via Dexie<br/>17 synced tables + outbox")]
    Repo --> IDB
    Engine["Sync engine"] <--> IDB
    HS["Health sync"] --> Repo
    Scores["Pure domain functions<br/>streak, records, scores"] -.computed on read.-> UI
    SW["Service worker<br/>(precached app shell)"]
  end

  subgraph CF["Cloudflare (free plan)"]
    Assets["Static assets<br/>(dist/)"]
    Worker["Worker: /api/* only"]
    KV[("KV: encrypted Google<br/>refresh token, OAuth state")]
    AI["Workers AI<br/>(Llama 4 Scout, dormant)"]
    Worker --- KV
    Worker --- AI
  end

  subgraph SB["Supabase (free plan)"]
    Auth["Auth: Google sign-in"]
    PG[("Postgres + RLS<br/>synced_at trigger, pg_cron purge")]
  end

  Google["Google Health API v4<br/>(Fitbit data)"]

  Engine <-->|"upsert / pull since synced_at"| PG
  UI -->|sign in| Auth
  HS -->|"GET /api/health/days<br/>(Supabase token)"| Worker
  Worker -->|"checks owner"| Auth
  Worker -->|"OAuth + daily data"| Google
  Phone -->|"first load, updates"| Assets
```

### The parts

| Part | Where | What it does |
|---|---|---|
| **Screens** | `src/features/*`, `src/app/*`, `src/components/*` | React components. They read with Dexie's `useLiveQuery` (screens re-render when the data changes) and write only through feature `ops.ts` files, which call `repo`. |
| **Local database** | `src/db/db.ts`, `src/db/types.ts` | IndexedDB through Dexie: 17 synced tables, plus `outbox` (changes waiting to upload), `meta` (sync cursors, health status) and `rejected` (rows the server refused). |
| **Repository** | `src/db/repo.ts` | The only way to write. Each insert, update, soft delete or restore commits the row *and* its outbox entry in one transaction, then notifies the sync engine. |
| **Domain logic** | `src/domain/*` | Pure, tested functions: dates, streak, progression, records, summaries, health scoring, energy, trend weight. No React, no database. Tunable numbers live in `src/domain/config.ts` and `src/domain/health/config.ts`. |
| **Sync engine** | `src/sync/*` | Pushes the outbox to Supabase, then pulls anything newer. See [Sync](#sync). |
| **Health sync** | `src/features/health/sync.ts` | Asks the Worker for missing Fitbit days and saves them as ordinary rows, which then sync like anything else. |
| **Auth** | `src/auth/*` | Supabase Google sign-in, locked to the owner's email, with the user cached so the app opens offline. |
| **Worker** | `worker/*` | The only server code. Holds the Google connection and fetches Fitbit data; also a dormant meal-parsing endpoint. Everything that isn't `/api/*` is served as a static file. |
| **Supabase** | `supabase/migrations/*` | Postgres tables with row-level security, a trigger that stamps `synced_at`, a last-write-wins guard and a nightly purge. No foreign keys and no business logic. |

## Key decisions

These are the choices that are expensive to change. Most were fixed in the PRD; the Worker one was added when Fitbit arrived.

| # | Decision | Why | Consequence |
|---|---|---|---|
| 1 | **The phone is the source of truth** | The gym has bad signal; logging must never wait on the network | Every screen reads IndexedDB. The server is a replica. |
| 2 | **Client-generated UUIDs** | Rows can be created offline and linked before the server sees them | Health rows and fixed rows use deterministic UUIDv5 ids, so two devices never make two copies of the same date. |
| 3 | **Outbox in the same transaction as the write** | A change can never be saved without also being queued | No lost changes when the app is killed. |
| 4 | **Last write wins on `updated_at`** | One user, normally on one phone | Simple merge both on the phone (`merge.ts`) and on the server (`002_lww_guard.sql`). |
| 5 | **No foreign keys on the server** | A push must never get stuck on ordering | The phone enforces references; the engine still pushes parent tables first. |
| 6 | **Soft deletes, purged after 30 days** | Undo and "Recently deleted" | `deleted_at` on every row; a pg_cron job and `purgeLocal` clean up. |
| 7 | **Computed, never stored** | One formula fix corrects all history | Records, streaks, trends and health scores are recalculated on read. |
| 8 | **A Worker only for what needs a secret** | Google's refresh token can't live on the phone | The Worker holds the token and passes data through; scoring stays on the phone so the Worker stays within 10 ms of CPU. |
| 9 | **Pull, not push, for health data** | No scheduled job and no Supabase admin key on the Worker | The app asks for missing days when it opens. |
| 10 | **Zero cost** | Single user, no budget | Free tiers only, no payment method on any account. See [Cost model](#cost-model). |

## Sync

Code: [`src/sync/engine.ts`](../src/sync/engine.ts), [`merge.ts`](../src/sync/merge.ts), [`supabaseRemote.ts`](../src/sync/supabaseRemote.ts), [`index.ts`](../src/sync/index.ts).

```mermaid
sequenceDiagram
  participant S as Screen
  participant R as repo
  participant L as IndexedDB
  participant E as Sync engine
  participant P as Supabase Postgres
  S->>R: update(table, id, changes)
  R->>L: put row (updated_at = now) + outbox entry, one transaction
  R-->>E: write happened → sync in 3 s
  Note over E: Push
  E->>L: read outbox, group by table (parents first)
  E->>P: upsert pages of 500 on (user_id, id)
  P->>P: trigger: keep the newer updated_at, stamp synced_at
  E->>L: clear sent entries; park refused rows in "rejected"
  Note over E: Pull
  E->>P: rows with synced_at > last pull − 5 s, per table
  E->>L: merge: skip rows still in outbox; newer updated_at wins
  E->>L: save new cursor in meta
```

**When it runs:** on sign-in, when the app returns to the foreground, when the connection comes back, and 3 seconds after any write. Requests coalesce, so a burst of ticks becomes one sync. It doesn't use the Background Sync API, which not every phone browser supports.

**Failures:**
- A network, auth or schema error retries with exponential backoff (2 s doubling to 5 min, with jitter).
- A row the server refuses because of its contents (a constraint, a bad value, row security) is retried alone, so good rows in the same page still go up. Refused rows wait in `rejected` until you retry them; the rest of sync carries on.
- A push failure doesn't stop the pull. Rows still waiting to upload are protected from being overwritten by the merge.
- Rows written before a migration adds their column are refused until it exists. That's why migrations go in before the deploy that uses them.

**Correctness details:**
- `nowIso()` in `repo.ts` makes timestamps strictly increasing, so two writes in the same millisecond keep their order.
- The pull steps back 5 seconds from its cursor in case a server transaction committed out of order.
- `synced_at` is always the server's clock (trigger in `001`/`002`). The phone never sends its own.
- Postgres `numeric` can arrive as a string; `normalize.ts` turns known numeric columns back into numbers.
- Since migration `006`, the server's primary key is `(user_id, id)`, so deterministic ids can't collide across accounts.

## Authentication and access

```mermaid
flowchart LR
  A[Google account] -->|OAuth via Supabase| B[Supabase session]
  B -->|email = VITE_OWNER_EMAIL?| C{Owner?}
  C -->|no| D[Signed out: 'private to its owner']
  C -->|yes| E[Signed in, user cached for offline]
  E -->|JWT| F[Postgres RLS: user_id = auth.uid]
  E -->|Bearer token| G[Worker checkOwner → Supabase /auth/v1/user → email = OWNER_EMAIL]
```

Four layers keep it to one person:
1. Sign-ups are turned off in Supabase after the owner's first sign-in.
2. The app signs out any account whose email isn't the owner's.
3. Row-level security on every table limits rows to `user_id = auth.uid()`.
4. Every Worker endpoint checks the caller's Supabase token against Supabase and compares the email with `OWNER_EMAIL`, so nobody else can spend the Google quota or the AI allowance.

## The Worker

Code: [`worker/index.ts`](../worker/index.ts). Wrangler sends only `/api/*` to the Worker (`run_worker_first`); everything else is a static asset, and unknown paths serve `index.html`.

| Endpoint | Method | What it does |
|---|---|---|
| `/api/health/connect` | POST | Owner only. Makes a PKCE verifier and a single-use state (10 min in KV), returns Google's consent URL. |
| `/api/health/callback` | GET | Google redirects here. Checks state, exchanges the code, encrypts the refresh token with AES-GCM (key from the `HEALTH_TOKEN_KEY` secret, KV key bound as additional data) and stores it under `google:refresh`. |
| `/api/health/status` | GET | Owner only. Reads KV, doesn't call Google. Says whether you're connected and whether the grant covers the food log. |
| `/api/health/disconnect` | POST | Owner only. Revokes the token at Google and deletes it. |
| `/api/health/days?from&to` | GET | Owner only. Up to 30 days. Refreshes the access token, fetches each data type once, 250 ms apart (Google allows 5 a second), maps the responses to `health_day` and `fitbit_workout` shapes in `healthMap.ts`, and returns them. |
| `/api/meal-parse` | POST | Owner only. Dormant since food left. Sends meal text or a photo to Llama 4 Scout on Workers AI and returns a list of foods and grams, never nutrition. |

**What the Worker fetches from Google Health:**

| Kind | Types |
|---|---|
| Lists | sleep sessions (with stages, short awakenings, out-of-bed spells), daily HRV, resting heart rate, breathing rate, SpO₂, skin temperature, VO₂ max, exercise sessions, nutrition log, weight, body fat |
| Daily rollups | time in heart-rate zones, steps, Active Zone Minutes, total calories, active energy |

Scopes: `googlehealth.sleep.readonly`, `googlehealth.health_metrics_and_measurements.readonly`, `googlehealth.activity_and_fitness.readonly`, `googlehealth.nutrition.readonly`. All read-only.

The minute-by-minute heart-rate stream is never fetched; Strain uses the daily zone minutes instead.

## Health data pipeline

```mermaid
flowchart LR
  G[Google Health API] -->|raw daily payloads| M["healthMap.ts<br/>(Worker)"]
  M -->|"HealthDayData[], FitbitWorkoutData[]"| S["sync.ts<br/>(phone)"]
  S -->|"upsert by date, id = uuidv5(date)"| H[("health_day,<br/>fitbit_workout")]
  H -->|outbox| SB[(Supabase)]
  H --> F["scoreDay() / scoreTrend()<br/>src/domain/health"]
  F --> UI[Dials, detail screens, Progress › Health]
```

- **When:** on app open, on return to the foreground (at most hourly after a good run, immediately after a failed or cut-off one), and on Refresh.
- **Which days:** everything after the newest stored date, always including the last 3, never more than 30 back. Long ranges go in 10-day pieces, oldest first, each saved before the next, so closing the app mid-fetch keeps what arrived.
- **Merging:** a value Google stops sending (null) never erases a stored one, and unchanged rows aren't rewritten, so hourly refetches don't fill the outbox.
- **Refill:** when the Worker starts sending something new for days already stored, a version number (`HEALTH_REFILL`) makes each device refetch the whole 30-day window once.
- **Fitbit workouts:** each keeps Google's data-point name as its id source. A refetch never touches your `hidden` flag or a deletion. Transport and other non-training types (motorcycle rides) are dropped in the Worker.
- **Scoring** happens on the phone at read time, in `scoreDay()` and `scoreTrend()`. Nothing is stored. See [Domain logic](06-domain-logic.md#health-scores).

## Offline and installability

- **Service worker** (vite-plugin-pwa, Workbox) precaches every built asset and auto-updates. Navigation falls back to `index.html`, except `/privacy` (a real page) and `/api/*` (Google redirects to the callback).
- **Persistent storage** is requested on start, so the browser doesn't evict IndexedDB.
- **Manifest:** standalone, portrait, graphite theme colour, maskable icon.
- **Start-up:** Progress loads on demand so Recharts isn't in the first bundle; the condensed title font is preloaded before first paint; the theme is applied before React renders.

## Security and privacy

| Concern | How it's handled |
|---|---|
| Other people's access | Owner-only sign-in, RLS, Worker owner check (above). |
| Google token | Lives only in Worker KV, encrypted with AES-GCM. Never sent to the app, the database or logs. Disconnect revokes it. |
| Secrets | `GOOGLE_HEALTH_CLIENT_SECRET`, `HEALTH_TOKEN_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY` are Worker secrets. The Supabase publishable key and the Google client ID are public by design. |
| Request bodies | The meal endpoint never logs bodies. |
| Tracking | No analytics, no third-party scripts. Fonts are bundled. |
| Data loss | Phone and cloud copies; soft deletes; manual export (the free Supabase plan has no backups). |
| Privacy policy | Static page at `/privacy`, required by Google's consent screen. |

## Cost model

| Service | Free allowance | Delta's use |
|---|---|---|
| Cloudflare Workers | 100,000 requests a day, 10 ms CPU per request | A few dozen requests a day; scoring is on the phone to stay under the CPU limit |
| Cloudflare KV | 1,000 writes a day | A handful (OAuth state, token refresh) |
| Workers AI | 10,000 neurons a day | 0 now; about 25 per meal when food logging existed |
| Supabase | Free project; pauses after a week without activity | One user's rows; a GitHub Action calls `keepalive()` twice a week |
| Google Health API | Free | One call per data type per fetch, 250 ms apart |

No account has a payment method, so hitting any limit only pauses that feature.
