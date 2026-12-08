import { describe, expect, it } from 'vitest'
import { nightClock, nightFacts, nightSentence, usualNight } from './sleepTimeline'
import { shiftDate } from './days'
import { blankDay, sampleNight, sampleTimeline } from './testDays'

const DATE = '2026-10-27'

/** Seven or more prior nights like `over`, ending the day before DATE. */
const history = (n: number, over: Parameters<typeof sampleNight>[1] = {}) =>
  Array.from({ length: n }, (_, i) => sampleNight(shiftDate(DATE, -1 - i), over))

describe('nightFacts', () => {
  it('reads the four facts and time out of bed from the timeline', () => {
    expect(nightFacts(sampleNight(DATE))).toEqual({
      staged: true,
      lengthMin: 456,
      fellAsleepMin: 14,
      wakeUps: 3,
      stirs: 4,
      restorativeMin: 214,
      restorativePct: (214 / 424) * 100,
      cycles: 4,
      outOfBed: { count: 1, minutes: 4, firstAt: 383 },
    })
  })

  it("prefers Google's minutes to fall asleep, and merges REM split by a brief wake", () => {
    const t = sampleTimeline()
    t.fallAsleepMin = 9
    // Split the last REM period with a two-minute wake: still one cycle, but a wake-up.
    t.stages.splice(17, 1, [420, 12, 'r'], [432, 2, 'w'], [434, 16, 'r'])
    const f = nightFacts(sampleNight(DATE, { sleep_timeline: t }))!
    expect(f.fellAsleepMin).toBe(9)
    expect(f.cycles).toBe(4)
    expect(f.wakeUps).toBe(4)
  })

  it('counts back-to-back awake stretches once and ignores the final wake', () => {
    const t = { v: 1 as const, stages: [[0, 5, 'w'], [5, 100, 'l'], [105, 3, 'w'], [108, 2, 'w'], [110, 50, 'd'], [160, 10, 'w']] as never, stirs: [], out: [], fallAsleepMin: null }
    expect(nightFacts(sampleNight(DATE, { sleep_timeline: t }))).toMatchObject({ wakeUps: 1, outOfBed: null, lengthMin: 170 })
  })

  it('leaves restorative and cycles out of a classic night, and is null without a timeline', () => {
    const t = { v: 1 as const, stages: [[0, 300, 'a'], [300, 20, 's'], [320, 100, 'a']] as never, stirs: [], out: [], fallAsleepMin: null }
    expect(nightFacts(blankDay(DATE, { sleep_timeline: t }))).toMatchObject({ staged: false, restorativeMin: null, cycles: null, fellAsleepMin: 0 })
    expect(nightFacts(blankDay(DATE))).toBeNull()
  })
})

describe('usualNight', () => {
  it('needs 7 prior nights, and takes medians of each stage', () => {
    expect(usualNight([...history(6), sampleNight(DATE)], DATE).deepMin).toBeNull()
    const days = [...history(4, { sleep_deep_minutes: 80 }), ...history(7).slice(4), sampleNight(DATE, { sleep_deep_minutes: 999 })]
    const u = usualNight(days, DATE)
    expect(u.deepMin).toBe(80)
    expect(u.remMin).toBe(113)
    expect(u.fellAsleepMin).toBe(14)
    expect(u.cycles).toEqual([4, 4])
  })

  it('uses stage minutes from nights synced before timelines existed', () => {
    const u = usualNight(history(8, { sleep_timeline: null }), DATE)
    expect(u.deepMin).toBe(101)
    expect(u.fellAsleepMin).toBeNull()
    expect(u.cycles).toBeNull()
  })
})

describe('nightSentence', () => {
  const say = (night: ReturnType<typeof sampleNight>, prior = history(10, { sleep_deep_minutes: 80, sleep_rem_minutes: 113 })) =>
    nightSentence(night, nightFacts(night), usualNight([...prior, night], DATE))

  it('says deeper than usual, and when most of it came', () => {
    // 70% of the 101 deep minutes is reached at minute 192.7, which is 02:25; the next hour is 03:00.
    expect(say(sampleNight(DATE))).toBe('Deeper than usual, and most of it came before 03:00.')
  })

  it('compares REM when deep is normal, and calls a typical night typical', () => {
    expect(say(sampleNight(DATE, { sleep_deep_minutes: 80, sleep_rem_minutes: 70 }))).toBe('Less REM than usual.')
    expect(say(sampleNight(DATE, { sleep_deep_minutes: 82 }))).toBe('A typical night for you.')
    expect(say(sampleNight(DATE, { sleep_deep_minutes: 50, sleep_rem_minutes: 150 }))).toBe('Less deep sleep than usual, but more REM.')
  })

  it('leads with a broken night, and says nothing without a usual to compare', () => {
    const t = sampleTimeline()
    t.stages = t.stages.flatMap((s, i) => (i > 1 && i < 16 && s[2] === 'l' ? [[s[0], 1, 'w'] as typeof s, [s[0] + 1, s[1] - 1, 'l'] as typeof s] : [s]))
    expect(say(sampleNight(DATE, { sleep_timeline: t }))).toMatch(/^A broken night: you woke \d+ times\.$/)
    expect(say(sampleNight(DATE), history(3))).toBeNull()
  })
})

it('turns minutes into the clock time of the night', () => {
  expect(nightClock(sampleNight(DATE), 0)).toBe('23:12')
  expect(nightClock(sampleNight(DATE), 62)).toBe('00:14')
  expect(nightClock(blankDay(DATE), 10)).toBeNull()
})
