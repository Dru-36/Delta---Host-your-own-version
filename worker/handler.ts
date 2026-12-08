import { checkOwner, type AuthEnv } from './auth'
import { buildMessages, MEAL_LIMITS, MODEL, parseModelOutput, RETRY_PROMPT, type ChatMessage, type MealItem } from './meal'

export interface Ai {
  run(model: string, input: Record<string, unknown>): Promise<unknown>
}

export interface Env extends AuthEnv {
  AI: Ai
  ASSETS: { fetch(request: Request): Promise<Response> }
}

/** What the app gets back: the items, or an error code it turns into a message. */
export type MealParseResponse =
  | { items: MealItem[] }
  | { error: 'unauthorized' | 'forbidden' | 'bad_request' | 'unreadable' | 'quota' | 'unavailable' }

const reply = (body: MealParseResponse, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

/** The model's text (or already-parsed JSON) from a Workers AI chat result. */
const responseOf = (out: unknown) => (out && typeof out === 'object' && 'response' in out ? (out as { response: unknown }).response : out)

/** Workers AI says so in its error text when the day's free neurons are spent. */
const isQuota = (e: unknown) => /neuron|allocation|quota|limit|4006|capacity exceeded/i.test(String(e))

/**
 * POST /api/meal-parse with { text?, image? }. The image is a downscaled JPEG data URL.
 * Bodies are never logged.
 */
export async function handleMealParse(request: Request, env: Env, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const auth = await checkOwner(request, env, fetchImpl)
  if (!auth.ok) return reply({ error: auth.status === 403 ? 'forbidden' : auth.status === 401 ? 'unauthorized' : 'unavailable' }, auth.status)

  let body: { text?: unknown; image?: unknown }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return reply({ error: 'bad_request' }, 400)
  }
  const text = typeof body.text === 'string' ? body.text.trim() : ''
  const image = typeof body.image === 'string' ? body.image : undefined
  if (text.length > MEAL_LIMITS.textChars) return reply({ error: 'bad_request' }, 413)
  if (image !== undefined && (!/^data:image\/(jpeg|png|webp);base64,/.test(image) || image.length > MEAL_LIMITS.imageChars))
    return reply({ error: 'bad_request' }, 413)
  if (!text && !image) return reply({ error: 'bad_request' }, 400)

  const messages: ChatMessage[] = buildMessages(text, image)
  try {
    const run = (m: ChatMessage[]) => env.AI.run(MODEL, { messages: m, max_tokens: 600, temperature: 0.1 })
    const first = responseOf(await run(messages))
    let items = parseModelOutput(first)
    if (!items) {
      // One retry, showing the model its own reply and asking for just the JSON.
      const said = typeof first === 'string' ? first : JSON.stringify(first)
      items = parseModelOutput(responseOf(await run([...messages, { role: 'assistant', content: said }, { role: 'user', content: RETRY_PROMPT }])))
    }
    if (!items) return reply({ error: 'unreadable' }, 422)
    return reply({ items })
  } catch (e) {
    return isQuota(e) ? reply({ error: 'quota' }, 429) : reply({ error: 'unavailable' }, 503)
  }
}
