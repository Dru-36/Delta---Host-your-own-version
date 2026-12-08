import { describe, expect, it } from 'vitest'
import { buildMessages, parseModelOutput } from './meal'

const roti = { said: '2 rotis', food: 'roti', search: ['chapati', 'phulka'], count: 2, unit: 'roti', grams: 80, type: 'dish', confidence: 'high' }

describe('parseModelOutput', () => {
  it('reads plain JSON text', () => {
    expect(parseModelOutput(JSON.stringify({ items: [roti] }))).toEqual([roti])
  })

  it('reads JSON inside code fences or a sentence', () => {
    expect(parseModelOutput('Here you go:\n```json\n' + JSON.stringify({ items: [roti] }) + '\n```')).toEqual([roti])
  })

  it('reads a reply Workers AI already parsed, bare or wrapped in an array', () => {
    expect(parseModelOutput({ items: [roti] })).toEqual([roti])
    expect(parseModelOutput([{ items: [roti] }])).toEqual([roti])
  })

  it('is null for a reply that isn’t the JSON asked for', () => {
    expect(parseModelOutput('Please describe your meal.')).toBeNull()
    expect(parseModelOutput('{"items": [ {"food": "roti"')).toBeNull()
    expect(parseModelOutput({ foods: [] })).toBeNull()
  })

  it('clamps amounts, drops items without a food, and caps the list', () => {
    const items = parseModelOutput({
      items: [
        { food: 'rice', grams: 5000 },
        { food: '', grams: 100 },
        { food: 'egg', count: 100, unit: 'egg', grams: '120' },
        ...Array.from({ length: 20 }, () => ({ food: 'x', grams: 10 })),
      ],
    })!
    expect(items[0]).toMatchObject({ said: 'rice', grams: 2000, count: null, unit: null, search: [], type: 'dish' })
    expect(items[1]).toMatchObject({ food: 'egg', count: 20, grams: 120 })
    expect(items).toHaveLength(14)
  })

  it('marks an item low confidence when the model gave no weight', () => {
    expect(parseModelOutput({ items: [{ food: 'salad', confidence: 'high' }] })![0]).toMatchObject({ grams: 100, confidence: 'low' })
  })
})

describe('buildMessages', () => {
  it('sends text as the user message', () => {
    expect(buildMessages(' poha and chai ')[1]).toEqual({ role: 'user', content: 'poha and chai' })
  })

  it('puts a photo inside the user message, with any hint', () => {
    const [, user] = buildMessages('dal is moong', 'data:image/jpeg;base64,AAAA')
    expect(user!.content).toEqual([
      { type: 'text', text: 'This photo is my meal. dal is moong' },
      { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA' } },
    ])
  })
})
