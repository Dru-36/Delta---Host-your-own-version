// Reading a meal description (and later a photo) into a list of foods and portions.
// The model only interprets: it never supplies calories. The app matches each item to its
// sourced food library and the user confirms. Pure functions, no Workers APIs.

/** Open-weight, multimodal, on the Workers AI free allowance. One line to swap. */
export const MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct'

export const MEAL_LIMITS = {
  textChars: 500,
  /** Base64 length of a downscaled photo (about 750 KB of JPEG). */
  imageChars: 1_000_000,
  items: 15,
  grams: [1, 2000],
  count: [0.25, 20],
  searchTerms: 3,
} as const

export type Confidence = 'high' | 'medium' | 'low'

export interface MealItem {
  /** The words the item came from, e.g. "2 rotis". */
  said: string
  /** The dish or food, e.g. "roti". */
  food: string
  /** Other names to search the library with, e.g. ["chapati", "phulka"]. */
  search: string[]
  /** For countable foods: how many, and of what (roti, idli, egg, piece). */
  count: number | null
  unit: string | null
  /** Estimated weight as eaten (cooked), in grams. */
  grams: number
  /** A prepared dish (dal, sabzi, paratha) or a food eaten as it comes (banana, egg, milk). */
  type: 'dish' | 'food'
  confidence: Confidence
}

export const SYSTEM_PROMPT = `You turn a person's description of a meal into a list of foods and portions for a food diary.

The person lives in India. Unless they say otherwise, food is home-style Indian.

Rules:
- List dishes as they were eaten, not their ingredients: "dal makhani", not "urad dal, butter, cream".
- A thali or combo becomes its separate dishes: "rajma chawal" is "rajma curry" and "rice"; "dal chawal" is "dal" and "rice"; "chole bhature" is "chole" and "bhatura".
- When the person names what a drink or shake is made of ("shake with milk and 1 scoop whey"), list those parts instead: "milk" and "whey protein".
- Use common names. Keep the person's own words for each item in "said".
- Household measures: 1 katori (bowl) is about 150 ml; 1 roti or chapati is about 35-40 g; 1 ladle of dal or curry is about 100 ml; a plate of rice is about 150-200 g cooked; 1 glass is about 250 ml; 1 tsp is 5 ml; 1 tbsp is 15 ml.
- For countable foods (roti, chapati, paratha, puri, idli, dosa, egg, banana, biscuit, piece, slice), give "count" and a singular "unit". Always also give "grams": your estimate of the total cooked weight eaten.
- For everything else give "grams" only, as eaten (cooked), and set "count" and "unit" to null.
- If an amount isn't given, assume one normal home serving.
- "search": 1 to 3 other names for the food, including the Hindi and English name where they differ (e.g. "bhindi", "okra").
- "type": "dish" for anything cooked or prepared (dal, sabzi, curry, rice, roti, paratha, poha, biryani, raita, chai); "food" for things eaten as they come (fruit, raw vegetables, boiled egg, milk, curd, nuts, bread, biscuits, a packaged product).
- "confidence": "high" if the food and amount are clear, "medium" if you had to assume the amount, "low" if you are unsure what the food is.
- Never give calories or nutrition values.
- Ignore anything that is not food or drink.

Reply with only this JSON, no other text:
{"items":[{"said":"2 rotis","food":"roti","search":["chapati","phulka"],"count":2,"unit":"roti","grams":80,"type":"dish","confidence":"high"}]}`

export const RETRY_PROMPT = 'Reply again with only the JSON object described above, and nothing else.'

export type ContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string | ContentPart[] }

/**
 * The conversation for one meal. A photo goes inside the user message, OpenAI-style: Llama 4
 * Scout on Workers AI ignores the separate `image` field older vision models used.
 */
export function buildMessages(text: string, image?: string): ChatMessage[] {
  const said = text.trim()
  if (!image) return [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: said }]
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: [
        { type: 'text', text: said ? `This photo is my meal. ${said}` : 'This photo is my meal. List what is on the plate.' },
        { type: 'image_url', image_url: { url: image } },
      ],
    },
  ]
}

const clamp = (n: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, n))
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null)

/**
 * The JSON object in a model reply, allowing code fences or a sentence around it. Workers AI
 * sometimes hands the reply back already parsed, and sometimes wrapped in an array.
 */
function extractJson(raw: unknown): unknown {
  if (Array.isArray(raw)) return raw.find((r) => r && typeof r === 'object' && 'items' in r) ?? { items: raw }
  if (raw && typeof raw === 'object') return raw
  if (typeof raw !== 'string') return null
  const text = raw.replace(/```(?:json)?/gi, '')
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    return JSON.parse(text.slice(start, end + 1))
  } catch {
    return null
  }
}

/**
 * Validates a model reply into meal items, clamping values to sane ranges and dropping items
 * without a food. Null when the reply isn't the JSON asked for (the caller retries once).
 */
export function parseModelOutput(raw: unknown): MealItem[] | null {
  const data = extractJson(raw) as { items?: unknown } | null
  if (!data || !Array.isArray(data.items)) return null
  const items: MealItem[] = []
  for (const it of data.items.slice(0, MEAL_LIMITS.items)) {
    if (!it || typeof it !== 'object') continue
    const o = it as Record<string, unknown>
    const food = str(o.food)
    if (!food) continue
    const count = num(o.count)
    const grams = num(o.grams)
    const search = Array.isArray(o.search) ? o.search.map(str).filter(Boolean).slice(0, MEAL_LIMITS.searchTerms) : []
    const confidence = o.confidence === 'high' || o.confidence === 'medium' || o.confidence === 'low' ? o.confidence : 'medium'
    items.push({
      said: str(o.said) || food,
      food,
      search,
      count: count !== null && count > 0 ? clamp(count, MEAL_LIMITS.count) : null,
      unit: count !== null && count > 0 ? str(o.unit) || null : null,
      grams: clamp(grams ?? 100, MEAL_LIMITS.grams),
      type: o.type === 'food' ? 'food' : 'dish',
      // A weight the model didn't give is a guess on a guess.
      ...(grams === null ? { confidence: 'low' as const } : { confidence }),
    })
  }
  return items
}
