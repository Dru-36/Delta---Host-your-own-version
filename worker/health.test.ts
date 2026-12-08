import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  accessToken,
  decryptToken,
  GOOGLE_REVOKE_URL,
  GOOGLE_TOKEN_URL,
  handleCallback,
  handleConnect,
  handleDays,
  handleDisconnect,
  handleStatus,
  healthSession,
  LIST_TYPES,
  NUTRITION_SCOPE,
  REQUEST_SPACING_MS,
  SCOPES,
  ROLLUP_TYPES,
  STATE_TTL_SECONDS,
  TOKEN_KEY,
  type HealthEnv,
  type KV,
} from './health'

const OWNER = 'owner@example.com'
const ORIGIN = 'https://delta.example.workers.dev'
const REFRESH = 'refresh-SECRET-1//abc'
const ACCESS = 'access-SECRET-ya29'

/** In-memory KV that remembers each put's options. */
function fakeKv() {
  const store = new Map<string, { value: string; ttl?: number }>()
  const kv: KV & { store: typeof store } = {
    store,
    get: vi.fn(async (k: string) => store.get(k)?.value ?? null),
    put: vi.fn(async (k: string, value: string, o?: { expirationTtl?: number }) => void store.set(k, { value, ttl: o?.expirationTtl })),
    delete: vi.fn(async (k: string) => void store.delete(k)),
  }
  return kv
}

const keyB64 = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))

const makeEnv = () => {
  const HEALTH = fakeKv()
  const env: HealthEnv = {
    SUPABASE_URL: 'https://x.supabase.co',
    SUPABASE_ANON_KEY: 'anon',
    OWNER_EMAIL: OWNER,
    HEALTH,
    HEALTH_TOKEN_KEY: keyB64,
    GOOGLE_HEALTH_CLIENT_ID: 'client-id',
    GOOGLE_HEALTH_CLIENT_SECRET: 'client-SECRET',
  }
  return { env, kv: HEALTH }
}

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>

/** fetch routed by URL: Supabase's user check, Google's token and revoke endpoints, the Health API. */
function mockFetch(opts: { email?: string | null; token?: Handler; revoke?: Handler; health?: Handler } = {}) {
  const { email = OWNER } = opts
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.endsWith('/auth/v1/user')) return email === null ? new Response('{}', { status: 401 }) : Response.json({ email })
    if (url === GOOGLE_TOKEN_URL) return (opts.token ?? (() => Response.json({ access_token: ACCESS, refresh_token: REFRESH, scope: 's' })))(url, init)
    if (url === GOOGLE_REVOKE_URL) return (opts.revoke ?? (() => new Response('{}')))(url, init)
    if (url.startsWith('https://health.googleapis.com/')) return (opts.health ?? (() => Response.json({ dataPoints: [] })))(url, init)
    throw new Error(`unexpected fetch ${url}`)
  })
}

const req = (path: string, method = 'GET', token: string | null = 'tok') =>
  new Request(`${ORIGIN}${path}`, { method, headers: token ? { Authorization: `Bearer ${token}` } : {} })

/** Runs connect and returns the state Google would echo back. */
async function connect(env: HealthEnv) {
  const res = await handleConnect(req('/api/health/connect', 'POST'), env, mockFetch())
  const { url } = (await res.json()) as { url: string }
  return new URL(url).searchParams.get('state')!
}

const callback = (env: HealthEnv, params: Record<string, string>, f = mockFetch()) =>
  handleCallback(new Request(`${ORIGIN}/api/health/callback?${new URLSearchParams(params)}`), env, f)

const formOf = (init?: RequestInit) => new URLSearchParams(String(init?.body))

afterEach(() => vi.restoreAllMocks())

describe('connect', () => {
  it('turns away anyone but the owner, without storing state', async () => {
    const { env, kv } = makeEnv()
    expect((await handleConnect(req('/api/health/connect', 'POST', null), env, mockFetch())).status).toBe(401)
    expect((await handleConnect(req('/api/health/connect', 'POST'), env, mockFetch({ email: null }))).status).toBe(401)
    expect((await handleConnect(req('/api/health/connect', 'POST'), env, mockFetch({ email: 'x@y.z' }))).status).toBe(403)
    expect(kv.put).not.toHaveBeenCalled()
  })

  it('stores a 10-minute state with a PKCE verifier and returns Google’s consent URL', async () => {
    const { env, kv } = makeEnv()
    const res = await handleConnect(req('/api/health/connect', 'POST'), env, mockFetch())
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    const url = new URL(((await res.json()) as { url: string }).url)
    const p = url.searchParams
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(p.get('redirect_uri')).toBe(`${ORIGIN}/api/health/callback`)
    expect(p.get('access_type')).toBe('offline')
    expect(p.get('prompt')).toBe('consent')
    expect(p.get('include_granted_scopes')).toBe('true')
    expect(p.get('code_challenge_method')).toBe('S256')
    expect(p.get('scope')!.split(' ')).toHaveLength(4)
    expect(p.get('scope')!.split(' ')).toContain(NUTRITION_SCOPE)

    const state = p.get('state')!
    const saved = kv.store.get(`oauth:${state}`)!
    expect(saved.ttl).toBe(STATE_TTL_SECONDS)
    const { verifier } = JSON.parse(saved.value) as { verifier: string }
    // The URL carries the challenge, never the verifier.
    expect(url.toString()).not.toContain(verifier)
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
    const challenge = btoa(String.fromCharCode(...digest)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    expect(p.get('code_challenge')).toBe(challenge)
  })
})

describe('callback', () => {
  it('rejects a missing or unknown state without calling Google', async () => {
    const { env, kv } = makeEnv()
    const f = mockFetch()
    for (const params of [{ code: 'c' }, { code: 'c', state: 'A'.repeat(43) }, { code: 'c', state: 'bad' }]) {
      const res = await callback(env, params, f)
      expect(res.status).toBe(302)
      expect(res.headers.get('Location')).toBe(`${ORIGIN}/settings?health=error&reason=state`)
    }
    expect(f).not.toHaveBeenCalled()
    expect(kv.store.has(TOKEN_KEY)).toBe(false)
  })

  it('uses a state once', async () => {
    const { env } = makeEnv()
    const state = await connect(env)
    expect((await callback(env, { code: 'c', state })).headers.get('Location')).toBe(`${ORIGIN}/settings?health=connected`)
    expect((await callback(env, { code: 'c', state })).headers.get('Location')).toBe(`${ORIGIN}/settings?health=error&reason=state`)
  })

  it('rejects a state older than 10 minutes even if KV still has it', async () => {
    const { env } = makeEnv()
    const state = await connect(env)
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + STATE_TTL_SECONDS * 1000 + 1)
    expect((await callback(env, { code: 'c', state })).headers.get('Location')).toContain('reason=state')
  })

  it('reports a refused consent and uses up the state', async () => {
    const { env, kv } = makeEnv()
    const state = await connect(env)
    expect((await callback(env, { error: 'access_denied', state })).headers.get('Location')).toContain('reason=denied')
    expect(kv.store.has(`oauth:${state}`)).toBe(false)
  })

  it('exchanges the code with the PKCE verifier and stores the refresh token encrypted', async () => {
    const { env, kv } = makeEnv()
    const state = await connect(env)
    const { verifier } = JSON.parse(kv.store.get(`oauth:${state}`)!.value) as { verifier: string }
    const f = mockFetch()
    const res = await callback(env, { code: 'the-code', state }, f)
    expect(res.headers.get('Location')).toBe(`${ORIGIN}/settings?health=connected`)

    const exchange = f.mock.calls.find(([u]) => String(u) === GOOGLE_TOKEN_URL)!
    const form = formOf(exchange[1])
    expect(form.get('code')).toBe('the-code')
    expect(form.get('code_verifier')).toBe(verifier)
    expect(form.get('grant_type')).toBe('authorization_code')
    expect(form.get('redirect_uri')).toBe(`${ORIGIN}/api/health/callback`)

    const raw = kv.store.get(TOKEN_KEY)!.value
    expect(raw).not.toContain(REFRESH)
    expect(raw).not.toContain(ACCESS)
    const stored = JSON.parse(raw) as { iv: string; ct: string; connectedAt: string }
    expect(atob(stored.iv)).toHaveLength(12)
    expect(stored.ct).not.toBe(REFRESH)
    expect(await decryptToken(env, stored)).toBe(REFRESH)
    // No token material in KV outside the ciphertext.
    for (const [, v] of kv.store) expect(v.value).not.toMatch(/SECRET/)
  })

  it('reports a failed exchange or a missing refresh token, storing nothing', async () => {
    for (const [token, reason] of [
      [() => Response.json({ error: 'invalid_grant' }, { status: 400 }), 'exchange'],
      [() => Response.json({ access_token: ACCESS }), 'no_refresh'],
    ] as const) {
      const { env, kv } = makeEnv()
      const state = await connect(env)
      const res = await callback(env, { code: 'c', state }, mockFetch({ token }))
      expect(res.headers.get('Location')).toBe(`${ORIGIN}/settings?health=error&reason=${reason}`)
      expect(kv.store.has(TOKEN_KEY)).toBe(false)
    }
  })
})

/** Connects and returns the env with a stored token. */
async function connected() {
  const { env, kv } = makeEnv()
  const state = await connect(env)
  await callback(env, { code: 'c', state })
  return { env, kv }
}

describe('status', () => {
  it('is owner-only and says whether a token is stored', async () => {
    const { env } = makeEnv()
    expect((await handleStatus(req('/api/health/status', 'GET', null), env, mockFetch())).status).toBe(401)
    expect(await (await handleStatus(req('/api/health/status'), env, mockFetch())).json()).toEqual({ connected: false, food: false })

    const c = await connected()
    const body = (await (await handleStatus(req('/api/health/status'), c.env, mockFetch())).json()) as { connected: boolean; connectedAt: string }
    expect(body).toEqual({ connected: true, connectedAt: expect.any(String), food: false })
    expect(JSON.stringify(body)).not.toMatch(/SECRET|"iv"|"ct"/)
  })

  it('says whether the stored grant covers the food log', async () => {
    const status = async (scope: string | undefined) => {
      const { env } = makeEnv()
      const state = await connect(env)
      await callback(env, { code: 'c', state }, mockFetch({ token: () => Response.json({ access_token: ACCESS, refresh_token: REFRESH, ...(scope === undefined ? {} : { scope }) }) }))
      return ((await (await handleStatus(req('/api/health/status'), env, mockFetch())).json()) as { food: boolean }).food
    }
    expect(await status(SCOPES.join(' '))).toBe(true)
    // A grant from before phase 2, and one that doesn't say.
    expect(await status(SCOPES.filter((s) => s !== NUTRITION_SCOPE).join(' '))).toBe(false)
    expect(await status(undefined)).toBe(false)
  })
})

describe('disconnect', () => {
  it('is owner-only', async () => {
    const { env, kv } = await connected()
    expect((await handleDisconnect(req('/api/health/disconnect', 'POST'), env, mockFetch({ email: 'x@y.z' }))).status).toBe(403)
    expect(kv.store.has(TOKEN_KEY)).toBe(true)
  })

  it('revokes the refresh token at Google and deletes it', async () => {
    const { env, kv } = await connected()
    const f = mockFetch()
    const res = await handleDisconnect(req('/api/health/disconnect', 'POST'), env, f)
    expect(await res.json()).toEqual({ connected: false })
    const revoke = f.mock.calls.find(([u]) => String(u) === GOOGLE_REVOKE_URL)!
    expect(formOf(revoke[1]).get('token')).toBe(REFRESH)
    expect(kv.store.has(TOKEN_KEY)).toBe(false)
  })

  it('still deletes when Google’s revoke fails', async () => {
    const { env, kv } = await connected()
    const f = mockFetch({
      revoke: () => {
        throw new Error('down')
      },
    })
    expect((await handleDisconnect(req('/api/health/disconnect', 'POST'), env, f)).status).toBe(200)
    expect(kv.store.has(TOKEN_KEY)).toBe(false)
  })
})

describe('accessToken', () => {
  it('is not connected with nothing stored', async () => {
    const { env } = makeEnv()
    expect(await accessToken(env, mockFetch())).toEqual({ ok: false, reason: 'not_connected' })
  })

  it('refreshes with the decrypted token, once per session', async () => {
    const { env } = await connected()
    const f = mockFetch({ token: () => Response.json({ access_token: 'fresh' }) })
    const session = healthSession(env, f)
    expect(await session.accessToken()).toEqual({ ok: true, token: 'fresh' })
    expect(await session.accessToken()).toEqual({ ok: true, token: 'fresh' })
    const calls = f.mock.calls.filter(([u]) => String(u) === GOOGLE_TOKEN_URL)
    expect(calls).toHaveLength(1)
    expect(formOf(calls[0]![1]).get('refresh_token')).toBe(REFRESH)
    expect(formOf(calls[0]![1]).get('grant_type')).toBe('refresh_token')
  })

  it('clears the stored token on invalid_grant and reports not connected', async () => {
    const { env, kv } = await connected()
    const f = mockFetch({ token: () => Response.json({ error: 'invalid_grant' }, { status: 400 }) })
    expect(await accessToken(env, f)).toEqual({ ok: false, reason: 'not_connected' })
    expect(kv.store.has(TOKEN_KEY)).toBe(false)
    expect(await (await handleStatus(req('/api/health/status'), env, mockFetch())).json()).toEqual({ connected: false, food: false })
  })

  it('keeps the token on other failures', async () => {
    const { env, kv } = await connected()
    const f = mockFetch({ token: () => Response.json({ error: 'server_error' }, { status: 500 }) })
    expect(await accessToken(env, f)).toEqual({ ok: false, reason: 'unavailable' })
    expect(kv.store.has(TOKEN_KEY)).toBe(true)
  })
})

describe('no token leaks', () => {
  it('never logs tokens or puts them in a redirect', async () => {
    const logs: unknown[] = []
    for (const m of ['log', 'warn', 'error', 'info'] as const) vi.spyOn(console, m).mockImplementation((...a) => void logs.push(...a))
    const { env } = makeEnv()
    const state = await connect(env)
    const res = await callback(env, { code: 'c', state }, mockFetch({ token: () => Response.json({ access_token: ACCESS, refresh_token: REFRESH }) }))
    expect(res.headers.get('Location')).not.toMatch(/SECRET|code=|state=/)
    expect(await res.text()).toBe('')
    await accessToken(env, mockFetch({ token: () => Response.json({ error: 'invalid_grant', error_description: 'x' }, { status: 400 }) }))
    expect(JSON.stringify(logs)).not.toMatch(/SECRET/)
  })
})

describe('days', () => {
  const daysReq = (q: string, token: string | null = 'tok') => req(`/api/health/days?${q}`, 'GET', token)
  const noWait = vi.fn(async () => {})
  const filterOf = (url: string) => new URL(url).searchParams.get('filter')
  const healthCalls = (f: ReturnType<typeof mockFetch>) =>
    f.mock.calls.filter(([u]) => String(u).startsWith('https://health.googleapis.com/')).map(([u, init]) => ({ url: String(u), init }))

  it('is owner-only and never calls Google for anyone else', async () => {
    const { env } = await connected()
    const f = mockFetch({ email: 'x@y.z' })
    expect((await handleDays(daysReq('from=2026-01-01&to=2026-01-02', null), env, f, noWait)).status).toBe(401)
    expect((await handleDays(daysReq('from=2026-01-01&to=2026-01-02'), env, f, noWait)).status).toBe(403)
    expect(healthCalls(f)).toHaveLength(0)
  })

  it('accepts 1 to 30 days with an exclusive end, and refuses anything else', async () => {
    const { env } = await connected()
    for (const q of ['from=2026-01-01', 'from=2026-1-1&to=2026-01-05', 'from=2026-02-27&to=2026-02-30', 'from=2026-01-05&to=2026-01-05', 'from=2026-01-05&to=2026-01-01', 'from=2026-01-01&to=2026-02-01']) {
      const res = await handleDays(daysReq(q), env, mockFetch(), noWait)
      expect(res.status, q).toBe(400)
      expect(((await res.json()) as { error: string }).error).toBe('bad_range')
    }
    expect((await handleDays(daysReq('from=2026-01-01&to=2026-01-31'), env, mockFetch(), noWait)).status).toBe(200)
  })

  it('says not_connected (409) without a stored token', async () => {
    const { env } = makeEnv()
    const f = mockFetch()
    const res = await handleDays(daysReq('from=2026-01-01&to=2026-01-02'), env, f, noWait)
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'not_connected' })
    expect(healthCalls(f)).toHaveLength(0)
  })

  it('fetches each type once, follows pages, spaces requests and returns trimmed days', async () => {
    const { env } = await connected()
    const events: string[] = []
    const wait = vi.fn(async (ms: number) => void events.push(`wait ${ms}`))
    const health: Handler = (url, init) => {
      events.push('fetch')
      expect(new Headers(init?.headers).get('Authorization')).toBe(`Bearer ${ACCESS}`)
      const u = new URL(url)
      if (u.pathname.endsWith('/sleep/dataPoints')) {
        if (!u.searchParams.get('pageToken'))
          return Response.json({
            dataPoints: [
              {
                sleep: {
                  interval: { startTime: '2026-01-01T23:00:00Z', endTime: '2026-01-02T07:00:00Z' },
                  metadata: { mainSleep: true },
                  summary: { minutesInSleepPeriod: '480', minutesAsleep: '440', minutesAwake: '40' },
                },
              },
            ],
            nextPageToken: 'page-2',
          })
        return Response.json({
          dataPoints: [
            {
              sleep: {
                interval: { startTime: '2026-01-02T23:30:00Z', endTime: '2026-01-03T06:30:00Z' },
                metadata: { mainSleep: true },
                summary: { minutesInSleepPeriod: '420', minutesAsleep: '400', minutesAwake: '20' },
              },
            },
          ],
        })
      }
      if (u.pathname.endsWith('/daily-resting-heart-rate/dataPoints'))
        return Response.json({ dataPoints: [{ dailyRestingHeartRate: { date: { year: 2026, month: 1, day: 2 }, beatsPerMinute: '57' } }] })
      if (u.pathname.endsWith('/steps/dataPoints:dailyRollUp'))
        return Response.json({ rollupDataPoints: [{ civilStartTime: { date: { year: 2026, month: 1, day: 3 }, time: {} }, steps: { countSum: '9001' } }] })
      return Response.json({})
    }
    const f = mockFetch({ health })
    const res = await handleDays(daysReq('from=2026-01-01&to=2026-01-04'), env, f, wait)
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('no-store')

    const calls = healthCalls(f)
    // One request per list type (two pages for sleep) and one per rollup.
    expect(calls).toHaveLength(LIST_TYPES.length + 1 + ROLLUP_TYPES.length)
    for (const t of LIST_TYPES) expect(calls.filter((c) => new URL(c.url).pathname.endsWith(`/${t.id}/dataPoints`)).length).toBe(t.id === 'sleep' ? 2 : 1)
    expect(new URL(calls[1]!.url).searchParams.get('pageToken')).toBe('page-2')
    expect(filterOf(calls[0]!.url)).toBe('sleep.interval.end_time >= "2025-12-31T00:00:00Z" AND sleep.interval.end_time < "2026-01-05T00:00:00Z"')
    const rhr = calls.find((c) => c.url.includes('/daily-resting-heart-rate/'))!
    expect(filterOf(rhr.url)).toBe('daily_resting_heart_rate.date >= "2026-01-01" AND daily_resting_heart_rate.date < "2026-01-04"')
    const rollup = calls.find((c) => c.url.includes('/steps/dataPoints:dailyRollUp'))!
    expect(rollup.init?.method).toBe('POST')
    expect(JSON.parse(String(rollup.init?.body))).toEqual({
      range: { start: { date: { year: 2026, month: 1, day: 1 } }, end: { date: { year: 2026, month: 1, day: 4 } } },
      windowSizeDays: 1,
    })

    // Strictly one at a time, with a 250 ms gap before every request but the first.
    expect(events.filter((e) => e === 'fetch')).toHaveLength(calls.length)
    expect(events).toEqual(calls.flatMap((_, i) => (i === 0 ? ['fetch'] : [`wait ${REQUEST_SPACING_MS}`, 'fetch'])))

    const body = (await res.json()) as { days: Record<string, unknown>[]; skipped: string[]; fetchedAt: string }
    expect(body.skipped).toEqual([])
    expect(body.days.map((d) => d.date)).toEqual(['2026-01-02', '2026-01-03'])
    expect(body.days[0]).toMatchObject({ sleep_minutes_asleep: 440, resting_hr: 57, steps: null })
    expect(body.days[1]).toMatchObject({ sleep_minutes_asleep: 400, steps: 9001, sleep_end: '2026-01-03T06:30:00+00:00' })
  })

  it('asks for workouts, energy, the food log and scale readings with the right filters', async () => {
    const { env } = await connected()
    const f = mockFetch()
    const res = await handleDays(daysReq('from=2026-03-01&to=2026-03-04'), env, f, noWait)
    expect(res.status).toBe(200)
    const calls = healthCalls(f)
    const list = (id: string) => calls.find((c) => new URL(c.url).pathname.endsWith(`/dataTypes/${id}/dataPoints`))!
    expect(filterOf(list('exercise').url)).toBe('exercise.interval.civil_start_time >= "2026-03-01" AND exercise.interval.civil_start_time < "2026-03-04"')
    expect(new URL(list('exercise').url).searchParams.get('pageSize')).toBe('25')
    expect(filterOf(list('nutrition-log').url)).toBe('nutrition_log.interval.civil_start_time >= "2026-03-01" AND nutrition_log.interval.civil_start_time < "2026-03-04"')
    expect(filterOf(list('weight').url)).toBe('weight.sample_time.physical_time >= "2026-02-28T00:00:00Z" AND weight.sample_time.physical_time < "2026-03-05T00:00:00Z"')
    expect(filterOf(list('body-fat').url)).toBe('body_fat.sample_time.physical_time >= "2026-02-28T00:00:00Z" AND body_fat.sample_time.physical_time < "2026-03-05T00:00:00Z"')
    for (const id of ['total-calories', 'active-energy-burned']) {
      const rollup = calls.find((c) => c.url === `https://health.googleapis.com/v4/users/me/dataTypes/${id}/dataPoints:dailyRollUp`)!
      expect(rollup.init?.method).toBe('POST')
      expect(JSON.parse(String(rollup.init?.body))).toMatchObject({ range: { start: { date: { day: 1 } }, end: { date: { day: 4 } } }, windowSizeDays: 1 })
    }
    expect(await res.json()).toMatchObject({ days: [], workouts: [], skipped: [] })
  })

  it('skips the food log when the grant lacks its scope, and maps the rest', async () => {
    const { env } = await connected()
    const at = '19800s'
    const health: Handler = (url) => {
      const u = new URL(url)
      if (u.pathname.endsWith('/nutrition-log/dataPoints')) return new Response('{"error":{"code":403,"status":"PERMISSION_DENIED"}}', { status: 403 })
      if (u.pathname.endsWith('/exercise/dataPoints'))
        return Response.json({
          dataPoints: [
            {
              name: 'users/me/dataTypes/exercise/dataPoints/w1',
              exercise: {
                interval: { startTime: '2026-03-02T12:00:00Z', startUtcOffset: at, endTime: '2026-03-02T12:40:00Z', endUtcOffset: at },
                exerciseType: 'RUNNING',
                displayName: 'Run',
                activeDuration: '2400s',
              },
            },
            {
              name: 'users/me/dataTypes/exercise/dataPoints/m1',
              exercise: {
                interval: { startTime: '2026-03-02T04:00:00Z', startUtcOffset: at, endTime: '2026-03-02T04:30:00Z', endUtcOffset: at },
                exerciseType: 'MOTORCYCLE',
                displayName: 'Motorcycle',
              },
            },
          ],
        })
      if (u.pathname.endsWith('/weight/dataPoints'))
        return Response.json({ dataPoints: [{ weight: { sampleTime: { physicalTime: '2026-03-02T02:00:00Z', utcOffset: at }, weightGrams: '74210' } }] })
      if (u.pathname.endsWith('/total-calories/dataPoints:dailyRollUp'))
        return Response.json({ rollupDataPoints: [{ civilStartTime: { date: { year: 2026, month: 3, day: 2 } }, totalCalories: { kcalSum: 2350 } }] })
      return Response.json({})
    }
    const res = await handleDays(daysReq('from=2026-03-01&to=2026-03-04'), env, mockFetch({ health }), noWait)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { days: Record<string, unknown>[]; workouts: Record<string, unknown>[]; skipped: string[] }
    expect(body.skipped).toEqual(['nutrition-log'])
    expect(body.days).toEqual([expect.objectContaining({ date: '2026-03-02', scale_weight_kg: 74.2, calories_total: 2350, calories_in: null, meals: null })])
    expect(body.workouts).toEqual([expect.objectContaining({ name: 'users/me/dataTypes/exercise/dataPoints/w1', date: '2026-03-02', exercise_type: 'RUNNING', active_min: 40 })])
  })

  it('splits rollups into 14-day pieces with exclusive ends', async () => {
    const { env } = await connected()
    const f = mockFetch()
    expect((await handleDays(daysReq('from=2026-01-01&to=2026-01-31'), env, f, noWait)).status).toBe(200)
    const ranges = healthCalls(f)
      .filter((c) => c.url.includes('/time-in-heart-rate-zone/'))
      .map((c) => (JSON.parse(String(c.init?.body)) as { range: { start: { date: { day: number; month: number } }; end: { date: { day: number; month: number } } } }).range)
      .map((r) => `${r.start.date.month}/${r.start.date.day}-${r.end.date.month}/${r.end.date.day}`)
    expect(ranges).toEqual(['1/1-1/15', '1/15-1/29', '1/29-1/31'])
  })

  it('reports Google failures as 503 with a code, and skips a type Google refuses', async () => {
    const cases: [Handler, number, unknown][] = [
      [() => new Response('{"error":{"code":429}}', { status: 429 }), 503, { error: 'google_rate_limited' }],
      [() => new Response('{"error":{"code":500}}', { status: 500 }), 503, { error: 'google_unavailable' }],
      [() => new Response('{}', { status: 401 }), 503, { error: 'google_auth' }],
      [
        () => {
          throw new Error('down')
        },
        503,
        { error: 'google_unavailable' },
      ],
    ]
    for (const [health, status, body] of cases) {
      const { env } = await connected()
      const res = await handleDays(daysReq('from=2026-01-01&to=2026-01-02'), env, mockFetch({ health }), noWait)
      expect(res.status).toBe(status)
      expect(await res.json()).toEqual(body)
    }

    const { env } = await connected()
    const refuseVo2: Handler = (url) => (url.includes('/daily-vo2-max/') ? new Response('{"error":{"code":403}}', { status: 403 }) : Response.json({}))
    const res = await handleDays(daysReq('from=2026-01-01&to=2026-01-02'), env, mockFetch({ health: refuseVo2 }), noWait)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ days: [], skipped: ['daily-vo2-max'] })
  })

  it('never logs response bodies or tokens', async () => {
    const logs: unknown[] = []
    for (const m of ['log', 'warn', 'error', 'info'] as const) vi.spyOn(console, m).mockImplementation((...a) => void logs.push(...a))
    const { env } = await connected()
    const secretBody = () => new Response('{"error":{"message":"SECRET-body"}}', { status: 500 })
    await handleDays(daysReq('from=2026-01-01&to=2026-01-02'), env, mockFetch({ health: secretBody }), noWait)
    const refuse: Handler = () => new Response('{"error":{"message":"SECRET-body"}}', { status: 400 })
    await handleDays(daysReq('from=2026-01-01&to=2026-01-02'), env, mockFetch({ health: refuse }), noWait)
    expect(logs.length).toBeGreaterThan(0)
    expect(JSON.stringify(logs)).not.toMatch(/SECRET/)
  })
})
