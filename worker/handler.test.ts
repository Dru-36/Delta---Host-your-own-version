import { describe, expect, it, vi } from 'vitest'
import { handleMealParse, type Env } from './handler'

const OWNER = 'owner@example.com'
const supabase = (email: string | null) =>
  vi.fn(async () => (email === null ? new Response('{}', { status: 401 }) : Response.json({ email }))) as unknown as typeof fetch

const env = (run: (input: Record<string, unknown>) => Promise<unknown>): Env => ({
  SUPABASE_URL: 'https://x.supabase.co',
  SUPABASE_ANON_KEY: 'anon',
  OWNER_EMAIL: OWNER,
  AI: { run: vi.fn((_m: string, input: Record<string, unknown>) => run(input)) },
  ASSETS: { fetch: async () => new Response() },
})

const post = (body: unknown, token: string | null = 'tok') =>
  new Request('https://app/api/meal-parse', {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

const items = { items: [{ said: '2 rotis', food: 'roti', search: [], count: 2, unit: 'roti', grams: 80, type: 'dish', confidence: 'high' }] }

describe('handleMealParse', () => {
  it('returns the items for the owner', async () => {
    const e = env(async () => ({ response: JSON.stringify(items) }))
    const res = await handleMealParse(post({ text: '2 rotis' }), e, supabase(OWNER.toUpperCase()))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(items)
  })

  it('turns away a missing or bad token, and anyone but the owner, before calling the model', async () => {
    const e = env(async () => ({ response: JSON.stringify(items) }))
    expect((await handleMealParse(post({ text: 'x' }, null), e, supabase(OWNER))).status).toBe(401)
    expect((await handleMealParse(post({ text: 'x' }), e, supabase(null))).status).toBe(401)
    expect((await handleMealParse(post({ text: 'x' }), e, supabase('someone@else.com'))).status).toBe(403)
    expect(e.AI.run).not.toHaveBeenCalled()
  })

  it('rejects empty, oversized or non-image bodies', async () => {
    const e = env(async () => ({ response: '' }))
    const ok = supabase(OWNER)
    expect((await handleMealParse(post('not json'), e, ok)).status).toBe(400)
    expect((await handleMealParse(post({ text: ' ' }), e, ok)).status).toBe(400)
    expect((await handleMealParse(post({ text: 'x'.repeat(501) }), e, ok)).status).toBe(413)
    expect((await handleMealParse(post({ image: 'https://example.com/a.jpg' }), e, ok)).status).toBe(413)
    expect(e.AI.run).not.toHaveBeenCalled()
  })

  it('retries once when the reply isn’t JSON, then gives up with 422', async () => {
    const replies = ['Sure! What did you eat?', JSON.stringify(items)]
    const e = env(async () => ({ response: replies.shift() }))
    const res = await handleMealParse(post({ text: '2 rotis' }), e, supabase(OWNER))
    expect(await res.json()).toEqual(items)
    expect(e.AI.run).toHaveBeenCalledTimes(2)

    const never = env(async () => ({ response: 'no' }))
    expect((await handleMealParse(post({ text: '2 rotis' }), never, supabase(OWNER))).status).toBe(422)
  })

  it('says when the day’s free allowance is used up, apart from other failures', async () => {
    const quota = env(async () => {
      throw new Error('AiError: 4006: you have used up your daily free allocation of 10,000 neurons')
    })
    expect(await (await handleMealParse(post({ text: 'x' }), quota, supabase(OWNER))).json()).toEqual({ error: 'quota' })
    const down = env(async () => {
      throw new Error('InferenceUpstreamError')
    })
    expect((await handleMealParse(post({ text: 'x' }), down, supabase(OWNER))).status).toBe(503)
  })
})
