// The Google Health (Fitbit) connection. The Worker holds the owner's Google refresh token,
// encrypted in KV, and is the only thing that ever sees it: it never goes to the app, the
// logs, Supabase or a URL. Endpoints:
//   POST /api/health/connect     owner only; returns Google's consent URL
//   GET  /api/health/callback    Google redirects the browser here with ?code&state
//   GET  /api/health/status      owner only; { connected, connectedAt?, food }
//   POST /api/health/disconnect  owner only; revokes and deletes the token
//   GET  /api/health/days        owner only; ?from&to (YYYY-MM-DD, to exclusive) daily data and workouts
import { checkOwner, type AuthEnv } from './auth'
import { mapHealthDays, mapWorkouts, type FitbitWorkoutData, type HealthDayData, type HealthPayloads, type RollupPoint } from './healthMap'

/** The bits of Workers KV this file uses. */
export interface KV {
  get(key: string): Promise<string | null>
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>
  delete(key: string): Promise<void>
}

export interface HealthEnv extends AuthEnv {
  HEALTH: KV
  /** 32 random bytes, base64. Worker secret. */
  HEALTH_TOKEN_KEY: string
  GOOGLE_HEALTH_CLIENT_ID: string
  /** Worker secret. */
  GOOGLE_HEALTH_CLIENT_SECRET: string
}

export const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
export const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
export const HEALTH_API = 'https://health.googleapis.com/v4/'

/** The Fitbit food log. Added in phase 2, so a grant from before it lacks it until you reconnect. */
export const NUTRITION_SCOPE = 'https://www.googleapis.com/auth/googlehealth.nutrition.readonly'

export const SCOPES = [
  'https://www.googleapis.com/auth/googlehealth.sleep.readonly',
  'https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly',
  'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly',
  NUTRITION_SCOPE,
]

export const TOKEN_KEY = 'google:refresh'
const STATE_PREFIX = 'oauth:'
export const STATE_TTL_SECONDS = 600

/** What's stored under google:refresh. Only `ct` is secret, and it's encrypted. */
interface StoredToken {
  v: 1
  iv: string
  ct: string
  connectedAt: string
  scope?: string
}

/** Error codes the callback puts in `/settings?health=error&reason=`. Never token material. */
export type CallbackError = 'denied' | 'state' | 'exchange' | 'no_refresh' | 'config'

// ---------------------------------------------------------------------------------------------
// Encoding and crypto

const enc = new TextEncoder()
const dec = new TextDecoder()

function toBase64(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64)
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

const toBase64Url = (bytes: Uint8Array) => toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

const randomToken = () => toBase64Url(crypto.getRandomValues(new Uint8Array(32)))

/** 32 random bytes in base64url: 43 characters. */
const STATE_RE = /^[A-Za-z0-9_-]{43}$/

async function cryptoKey(env: HealthEnv): Promise<CryptoKey> {
  const raw = fromBase64(env.HEALTH_TOKEN_KEY ?? '')
  if (raw.length !== 32) throw new Error('HEALTH_TOKEN_KEY must be 32 bytes, base64')
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

// The KV key is bound in as additional data, so a ciphertext can't be replayed under another key.
const AAD = enc.encode(TOKEN_KEY)

export async function encryptToken(env: HealthEnv, token: string): Promise<{ iv: string; ct: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD }, await cryptoKey(env), enc.encode(token))
  return { iv: toBase64(iv), ct: toBase64(new Uint8Array(ct)) }
}

export async function decryptToken(env: HealthEnv, stored: { iv: string; ct: string }): Promise<string> {
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(stored.iv), additionalData: AAD },
    await cryptoKey(env),
    fromBase64(stored.ct),
  )
  return dec.decode(pt)
}

async function readStored(env: HealthEnv): Promise<StoredToken | null> {
  const raw = await env.HEALTH.get(TOKEN_KEY)
  if (!raw) return null
  try {
    const s = JSON.parse(raw) as StoredToken
    return s && s.v === 1 && typeof s.iv === 'string' && typeof s.ct === 'string' ? s : null
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------------------------
// Access tokens

export type AccessTokenResult = { ok: true; token: string } | { ok: false; reason: 'not_connected' | 'unavailable' }

/**
 * A fresh Google access token from the stored refresh token. The access token lives only in
 * memory, for one request: make one session per request and call `accessToken()` as often as
 * needed. If Google says the grant is gone (invalid_grant), the stored token is deleted and the
 * result is `not_connected`.
 */
export function healthSession(env: HealthEnv, fetchImpl: typeof fetch = fetch) {
  let pending: Promise<AccessTokenResult> | undefined
  return {
    accessToken(): Promise<AccessTokenResult> {
      pending ??= refreshAccessToken(env, fetchImpl).then((r) => {
        if (!r.ok) pending = undefined // let a later call in the same request retry
        return r
      })
      return pending
    },
  }
}

/** One-off form of `healthSession(env).accessToken()`. */
export const accessToken = (env: HealthEnv, fetchImpl: typeof fetch = fetch) => healthSession(env, fetchImpl).accessToken()

async function refreshAccessToken(env: HealthEnv, fetchImpl: typeof fetch): Promise<AccessTokenResult> {
  const stored = await readStored(env)
  if (!stored) return { ok: false, reason: 'not_connected' }
  let refreshToken: string
  try {
    refreshToken = await decryptToken(env, stored)
  } catch {
    // Wrong or rotated key. Keep the record so fixing the secret brings it back.
    console.warn('health: stored token could not be decrypted')
    return { ok: false, reason: 'unavailable' }
  }
  let res: Response
  try {
    res = await fetchImpl(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.GOOGLE_HEALTH_CLIENT_ID,
        client_secret: env.GOOGLE_HEALTH_CLIENT_SECRET,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    })
  } catch {
    return { ok: false, reason: 'unavailable' }
  }
  const body = (await res.json().catch(() => ({}))) as { access_token?: unknown; error?: unknown }
  if (!res.ok) {
    if (body.error === 'invalid_grant') {
      // Revoked, expired or password changed: the stored token is useless now.
      await env.HEALTH.delete(TOKEN_KEY)
      console.warn('health: refresh token rejected (invalid_grant); disconnected')
      return { ok: false, reason: 'not_connected' }
    }
    console.warn('health: token refresh failed', res.status, typeof body.error === 'string' ? body.error : '')
    return { ok: false, reason: 'unavailable' }
  }
  return typeof body.access_token === 'string' ? { ok: true, token: body.access_token } : { ok: false, reason: 'unavailable' }
}

// ---------------------------------------------------------------------------------------------
// Endpoints

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

const authError = (status: 401 | 403 | 503) =>
  json({ error: status === 403 ? 'forbidden' : status === 401 ? 'unauthorized' : 'unavailable' }, status)

const redirectUri = (request: Request) => `${new URL(request.url).origin}/api/health/callback`

/** POST /api/health/connect: a one-use state and PKCE verifier, and Google's consent URL. */
export async function handleConnect(request: Request, env: HealthEnv, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const auth = await checkOwner(request, env, fetchImpl)
  if (!auth.ok) return authError(auth.status)
  if (!env.GOOGLE_HEALTH_CLIENT_ID || !env.GOOGLE_HEALTH_CLIENT_SECRET || !env.HEALTH_TOKEN_KEY) return json({ error: 'not_configured' }, 503)

  const state = randomToken()
  const verifier = randomToken()
  const challenge = toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(verifier))))
  await env.HEALTH.put(STATE_PREFIX + state, JSON.stringify({ verifier, createdAt: Date.now() }), { expirationTtl: STATE_TTL_SECONDS })

  const url = new URL(GOOGLE_AUTH_URL)
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_HEALTH_CLIENT_ID,
    redirect_uri: redirectUri(request),
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  }).toString()
  return json({ url: url.toString() })
}

/** GET /api/health/callback: Google sends the browser back here. Always ends in a redirect. */
export async function handleCallback(request: Request, env: HealthEnv, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const url = new URL(request.url)
  const done = (result: { ok: true } | { ok: false; reason: CallbackError }) => {
    const to = new URL('/settings', url.origin)
    to.searchParams.set('health', result.ok ? 'connected' : 'error')
    if (!result.ok) to.searchParams.set('reason', result.reason)
    // The callback URL carries the code; keep it out of any Referer.
    return new Response(null, { status: 302, headers: { Location: to.toString(), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } })
  }

  // The state must be one this Worker issued in the last 10 minutes, and it's used up now.
  const state = url.searchParams.get('state') ?? ''
  if (!STATE_RE.test(state)) return done({ ok: false, reason: 'state' })
  const raw = await env.HEALTH.get(STATE_PREFIX + state)
  if (!raw) return done({ ok: false, reason: 'state' })
  await env.HEALTH.delete(STATE_PREFIX + state)
  let saved: { verifier?: unknown; createdAt?: unknown }
  try {
    saved = JSON.parse(raw) as typeof saved
  } catch {
    return done({ ok: false, reason: 'state' })
  }
  if (typeof saved.verifier !== 'string' || typeof saved.createdAt !== 'number' || Date.now() - saved.createdAt > STATE_TTL_SECONDS * 1000)
    return done({ ok: false, reason: 'state' })

  if (url.searchParams.has('error')) return done({ ok: false, reason: 'denied' })
  const code = url.searchParams.get('code')
  if (!code) return done({ ok: false, reason: 'exchange' })
  if (!env.GOOGLE_HEALTH_CLIENT_ID || !env.GOOGLE_HEALTH_CLIENT_SECRET || !env.HEALTH_TOKEN_KEY) return done({ ok: false, reason: 'config' })

  let res: Response
  try {
    res = await fetchImpl(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.GOOGLE_HEALTH_CLIENT_ID,
        client_secret: env.GOOGLE_HEALTH_CLIENT_SECRET,
        code,
        code_verifier: saved.verifier,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri(request),
      }),
    })
  } catch {
    return done({ ok: false, reason: 'exchange' })
  }
  const tokens = (await res.json().catch(() => ({}))) as { access_token?: unknown; refresh_token?: unknown; scope?: unknown; error?: unknown }
  if (!res.ok) {
    console.warn('health: code exchange failed', res.status, typeof tokens.error === 'string' ? tokens.error : '')
    return done({ ok: false, reason: 'exchange' })
  }
  if (typeof tokens.refresh_token !== 'string' || !tokens.refresh_token) return done({ ok: false, reason: 'no_refresh' })

  let sealed: { iv: string; ct: string }
  try {
    sealed = await encryptToken(env, tokens.refresh_token)
  } catch {
    console.warn('health: HEALTH_TOKEN_KEY is missing or invalid')
    return done({ ok: false, reason: 'config' })
  }
  const record: StoredToken = { v: 1, ...sealed, connectedAt: new Date().toISOString() }
  if (typeof tokens.scope === 'string') record.scope = tokens.scope
  await env.HEALTH.put(TOKEN_KEY, JSON.stringify(record))
  return done({ ok: true })
}

/**
 * GET /api/health/status. Reads KV only; doesn't call Google. `food` says whether the grant covers
 * the food log, so the app can ask for a reconnect.
 */
export async function handleStatus(request: Request, env: HealthEnv, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const auth = await checkOwner(request, env, fetchImpl)
  if (!auth.ok) return authError(auth.status)
  const stored = await readStored(env)
  const food = typeof stored?.scope === 'string' && stored.scope.split(' ').includes(NUTRITION_SCOPE)
  return json(stored ? { connected: true, connectedAt: stored.connectedAt, food } : { connected: false, food: false })
}

/** POST /api/health/disconnect: revoke at Google (best effort), then forget the token. */
export async function handleDisconnect(request: Request, env: HealthEnv, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const auth = await checkOwner(request, env, fetchImpl)
  if (!auth.ok) return authError(auth.status)
  const stored = await readStored(env)
  if (stored) {
    try {
      const token = await decryptToken(env, stored)
      // Revoking the refresh token removes the whole grant at Google.
      const res = await fetchImpl(GOOGLE_REVOKE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token }),
      })
      if (!res.ok) console.warn('health: revoke returned', res.status)
    } catch {
      console.warn('health: revoke failed')
    }
  }
  await env.HEALTH.delete(TOKEN_KEY)
  return json({ connected: false })
}


// ---------------------------------------------------------------------------------------------
// Daily data
//
// GET /api/health/days?from=YYYY-MM-DD&to=YYYY-MM-DD (to exclusive, at most 30 days). Fetches each
// data type once for the whole range, one request at a time, and returns it trimmed to one
// object per local date plus the range's workouts (see healthMap.ts). The phone does all the scoring.
//
// Filter members are the ones that worked against the real API: sleep on interval.end_time
// (RFC 3339 UTC), daily types on date (civil). dailyRollUp has no filter; its end is exclusive.
// Phase 2's are inferred from the same patterns and not yet checked live: exercise and the food
// log on interval.civil_start_time (civil dates), weight and body fat on
// sample_time.physical_time (RFC 3339 UTC).

export const DAYS_MAX = 30
/** Google allows 5 requests a second per user; 250 ms apart stays under it. */
export const REQUEST_SPACING_MS = 250
/** Rollups are capped at 14 days for some types, so longer ranges go in 14-day pieces. */
const ROLLUP_MAX_DAYS = 14
/** A guard against a runaway nextPageToken loop. */
const MAX_PAGES = 20

/**
 * How a list type is filtered: sessions by when they end (UTC), daily types by civil date,
 * civil-start sessions by local start date, samples by when they were taken (UTC).
 */
type ListKind = 'session' | 'daily' | 'civil-start' | 'sample'
type ListType = { id: string; kind: ListKind; into: 'sleep' | 'daily' | 'exercise' | 'nutrition' | 'weight' | 'bodyFat'; pageSize?: number }
export const LIST_TYPES: readonly ListType[] = [
  { id: 'sleep', kind: 'session', into: 'sleep', pageSize: 25 },
  { id: 'daily-heart-rate-variability', kind: 'daily', into: 'daily' },
  { id: 'daily-resting-heart-rate', kind: 'daily', into: 'daily' },
  { id: 'daily-respiratory-rate', kind: 'daily', into: 'daily' },
  { id: 'daily-oxygen-saturation', kind: 'daily', into: 'daily' },
  { id: 'daily-sleep-temperature-derivations', kind: 'daily', into: 'daily' },
  { id: 'daily-vo2-max', kind: 'daily', into: 'daily' },
  // 25 is the most a page of sessions may hold.
  { id: 'exercise', kind: 'civil-start', into: 'exercise', pageSize: 25 },
  // Needs NUTRITION_SCOPE; a grant without it gets a 403, and the type is skipped.
  { id: 'nutrition-log', kind: 'civil-start', into: 'nutrition' },
  { id: 'weight', kind: 'sample', into: 'weight' },
  { id: 'body-fat', kind: 'sample', into: 'bodyFat' },
]
export const ROLLUP_TYPES: readonly { id: string; into: 'zones' | 'steps' | 'azm' | 'totalCalories' | 'activeEnergy' }[] = [
  { id: 'time-in-heart-rate-zone', into: 'zones' },
  { id: 'steps', into: 'steps' },
  { id: 'active-zone-minutes', into: 'azm' },
  { id: 'total-calories', into: 'totalCalories' },
  { id: 'active-energy-burned', into: 'activeEnergy' },
]

/** Why a days request failed at Google. Codes only: never a body. */
export type GoogleFailure = 'google_auth' | 'google_rate_limited' | 'google_unavailable'

class GoogleError extends Error {
  constructor(readonly code: GoogleFailure) {
    super(code)
  }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const dayMs = (d: string) => (DATE_RE.test(d) ? Date.parse(`${d}T00:00:00Z`) : NaN)
const validDate = (d: string) => !Number.isNaN(dayMs(d)) && new Date(dayMs(d)).toISOString().slice(0, 10) === d
const shiftDate = (d: string, days: number) => new Date(dayMs(d) + days * 86_400_000).toISOString().slice(0, 10)
const civil = (d: string) => {
  const [year, month, day] = d.split('-').map(Number)
  return { date: { year, month, day } }
}

function listFilter(t: ListType, from: string, to: string): string {
  const f = t.id.replace(/-/g, '_')
  if (t.kind === 'daily') return `${f}.date >= "${from}" AND ${f}.date < "${to}"`
  if (t.kind === 'civil-start') return `${f}.interval.civil_start_time >= "${from}" AND ${f}.interval.civil_start_time < "${to}"`
  // A night is filed under the local date it ends, a reading under the local date it was taken.
  // Widen the UTC window a day each side so any UTC offset is covered; the mapper drops the rest.
  const member = t.kind === 'sample' ? 'sample_time.physical_time' : 'interval.end_time'
  return `${f}.${member} >= "${shiftDate(from, -1)}T00:00:00Z" AND ${f}.${member} < "${shiftDate(to, 1)}T00:00:00Z"`
}

const defaultWait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** Sends Google requests one at a time, at least REQUEST_SPACING_MS apart. */
function googleClient(token: string, fetchImpl: typeof fetch, wait: (ms: number) => Promise<void>) {
  let sent = 0
  /** The parsed body, or null when Google refuses this one type (other 4xx): it's skipped. */
  return async function call(url: string, init: RequestInit = {}): Promise<Record<string, unknown> | null> {
    if (sent++ > 0) await wait(REQUEST_SPACING_MS)
    let res: Response
    try {
      res = await fetchImpl(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } })
    } catch {
      throw new GoogleError('google_unavailable')
    }
    if (res.ok) return ((await res.json().catch(() => null)) as Record<string, unknown> | null) ?? {}
    if (res.status === 401) throw new GoogleError('google_auth')
    if (res.status === 429) throw new GoogleError('google_rate_limited')
    if (res.status >= 500) throw new GoogleError('google_unavailable')
    return null
  }
}

/** Fetches every type for [from, to) and maps it. Throws GoogleError on a failure that isn't one type's. */
export async function fetchHealthDays(
  token: string,
  from: string,
  to: string,
  fetchImpl: typeof fetch = fetch,
  wait: (ms: number) => Promise<void> = defaultWait,
): Promise<{ days: HealthDayData[]; workouts: FitbitWorkoutData[]; skipped: string[] }> {
  const call = googleClient(token, fetchImpl, wait)
  const payloads: HealthPayloads = { sleep: [], daily: [], zones: [], steps: [], azm: [], exercise: [], totalCalories: [], activeEnergy: [], nutrition: [], weight: [], bodyFat: [] }
  const skipped: string[] = []

  for (const t of LIST_TYPES) {
    let pageToken: string | undefined
    for (let page = 0; page < MAX_PAGES; page++) {
      const url = new URL(`users/me/dataTypes/${t.id}/dataPoints`, HEALTH_API)
      url.searchParams.set('filter', listFilter(t, from, to))
      if (t.pageSize) url.searchParams.set('pageSize', String(t.pageSize))
      if (pageToken) url.searchParams.set('pageToken', pageToken)
      const body = await call(url.toString())
      if (!body) {
        skipped.push(t.id)
        break
      }
      if (Array.isArray(body.dataPoints)) (payloads[t.into] as unknown[]).push(...body.dataPoints)
      pageToken = typeof body.nextPageToken === 'string' && body.nextPageToken ? body.nextPageToken : undefined
      if (!pageToken) break
    }
  }

  for (const t of ROLLUP_TYPES) {
    const url = new URL(`users/me/dataTypes/${t.id}/dataPoints:dailyRollUp`, HEALTH_API).toString()
    for (let start = from; start < to; start = shiftDate(start, ROLLUP_MAX_DAYS)) {
      const end = shiftDate(start, ROLLUP_MAX_DAYS) < to ? shiftDate(start, ROLLUP_MAX_DAYS) : to
      const body = await call(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ range: { start: civil(start), end: civil(end) }, windowSizeDays: 1 }),
      })
      if (!body) {
        skipped.push(t.id)
        break
      }
      if (Array.isArray(body.rollupDataPoints)) payloads[t.into].push(...(body.rollupDataPoints as RollupPoint[]))
    }
  }

  return { days: mapHealthDays(payloads, from, to), workouts: mapWorkouts(payloads.exercise, from, to), skipped }
}

/** GET /api/health/days */
export async function handleDays(
  request: Request,
  env: HealthEnv,
  fetchImpl: typeof fetch = fetch,
  wait: (ms: number) => Promise<void> = defaultWait,
): Promise<Response> {
  const auth = await checkOwner(request, env, fetchImpl)
  if (!auth.ok) return authError(auth.status)

  const params = new URL(request.url).searchParams
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  if (!validDate(from) || !validDate(to)) return json({ error: 'bad_range' }, 400)
  const span = (dayMs(to) - dayMs(from)) / 86_400_000
  if (span < 1 || span > DAYS_MAX) return json({ error: 'bad_range', max: DAYS_MAX }, 400)

  const session = healthSession(env, fetchImpl)
  const token = await session.accessToken()
  if (!token.ok) return token.reason === 'not_connected' ? json({ error: 'not_connected' }, 409) : json({ error: 'unavailable' }, 503)

  try {
    const { days, workouts, skipped } = await fetchHealthDays(token.token, from, to, fetchImpl, wait)
    if (skipped.length) console.warn('health: types skipped', skipped.join(','))
    return json({ from, to, fetchedAt: new Date().toISOString(), days, workouts, skipped })
  } catch (e) {
    if (e instanceof GoogleError) {
      console.warn('health: days fetch failed', e.code)
      return json({ error: e.code }, 503)
    }
    console.warn('health: days fetch failed')
    return json({ error: 'unavailable' }, 503)
  }
}
