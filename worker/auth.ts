// Only the app's owner may use the AI endpoint, so nobody else can spend the daily allowance.

export interface AuthEnv {
  SUPABASE_URL: string
  SUPABASE_ANON_KEY: string
  OWNER_EMAIL: string
}

export type AuthResult = { ok: true } | { ok: false; status: 401 | 403 | 503 }

/**
 * Checks the Supabase access token the app sends by asking Supabase who it belongs to. That
 * stays correct whatever keys Supabase signs with, at the cost of one quick request.
 */
export async function checkOwner(request: Request, env: AuthEnv, fetchImpl: typeof fetch = fetch): Promise<AuthResult> {
  const token = /^Bearer (.+)$/.exec(request.headers.get('Authorization') ?? '')?.[1]
  if (!token) return { ok: false, status: 401 }
  let res: Response
  try {
    res = await fetchImpl(`${env.SUPABASE_URL}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: env.SUPABASE_ANON_KEY },
    })
  } catch {
    return { ok: false, status: 503 }
  }
  if (res.status === 401 || res.status === 403) return { ok: false, status: 401 }
  if (!res.ok) return { ok: false, status: 503 }
  const user = (await res.json()) as { email?: string }
  return (user.email ?? '').toLowerCase() === env.OWNER_EMAIL.toLowerCase() ? { ok: true } : { ok: false, status: 403 }
}
