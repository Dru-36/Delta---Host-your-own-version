import { describe, expect, it } from 'vitest'
import { coachLine } from './coach'
import type { RecoveryResult } from './recovery'
import { strainTarget } from './strainTarget'

const scored = (band: 'red' | 'yellow' | 'green'): RecoveryResult => ({
  status: 'scored',
  score: { red: 20, yellow: 50, green: 80 }[band],
  band,
  confidence: 'solid',
  compositeZ: 0,
  terms: [],
  drivers: [],
  baselineScore: 58,
  interaction: 0,
})
const base12 = (band: 'red' | 'yellow' | 'green' | null) => strainTarget(Array(28).fill(9.6), band)

describe('coach line', () => {
  it('has one line per band, with the target range', () => {
    expect(coachLine(scored('green'), base12('green'), 3)).toBe(
      'Recovered. Aim for 10–12 strain; go for the top set.',
    )
    expect(coachLine(scored('yellow'), base12('yellow'), null)).toBe(
      'Steady. Aim for 8–10 strain; train, but leave a rep in reserve.',
    )
    expect(coachLine(scored('red'), base12('red'), 2)).toBe(
      'Low recovery. Keep it light: 5–7 strain.',
    )
  })

  it('says when Recovery is calibrating, missing tonight, or recalibrating', () => {
    const t = base12(null)
    expect(
      coachLine({ status: 'calibrating', nights: 3, needed: 7, reason: 'too-few-nights' }, t, null),
    ).toBe('Recovery is calibrating (3 of 7 nights). Aim for 8–10 strain.')
    expect(
      coachLine(
        { status: 'calibrating', nights: 20, needed: 7, reason: 'no-hrv-tonight' },
        t,
        null,
      ),
    ).toBe('No Recovery today (no HRV from last night). Aim for 8–10 strain.')
    expect(
      coachLine(
        { status: 'calibrating', nights: 20, needed: 7, reason: 'stale-baseline' },
        t,
        null,
      ),
    ).toMatch(/recalibrating/)
    expect(coachLine(null, t, null)).toBe(
      'Recovery is calibrating (no nights yet). Aim for 8–10 strain.',
    )
  })

  it('switches to recovery once today’s target is reached', () => {
    expect(coachLine(scored('green'), base12('green'), 12.4)).toBe(
      'Target reached at 12.4 strain. Recover well tonight.',
    )
  })
})
