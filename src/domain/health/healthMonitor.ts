// Derived from Pulse's src/core/algorithms/healthMonitor.ts; see NOTICE.
// Last night's five vitals against personal ranges: "N of 5 in range". Google's Health API gives no
// personal HRV or resting-HR range, so each range is the baseline (from the nights before) ± 2σ; HRV's
// is taken on ln(ms) and shown back in ms. Skin temperature is the deviation from Google's baseline,
// with ± 2 × Google's 30-night SD as the range (Pulse's notes), else our own baseline ± 2σ. SpO2 is
// one-sided with a 95 % floor. Not ported: Pulse's illness signal.
import type { BaselineState, SignalKey } from './baselines'
import { isUsable, sigma, signalValue, skinTempDeviation } from './baselines'
import { HEALTH_MONITOR } from './config'
import type { HealthDayInput } from './types'

export type VitalStatus = 'in_range' | 'high' | 'low' | 'no_data'

export interface VitalReading {
  key: SignalKey
  /** Display units: bpm, ms, breaths/min, %, °C from usual. */
  value: number | null
  range: { low: number; high: number } | null
  rangeSource: 'google' | 'baseline' | null
  status: VitalStatus
}

export interface HealthMonitorResult {
  vitals: VitalReading[]
  /** "N of 5 in range". */
  inRange: number
  /** Vitals that are high or low. */
  flagged: number
  /** Vitals with a value and a range. */
  measured: number
}

const status = (value: number | null, range: { low: number; high: number } | null): VitalStatus =>
  value == null || range == null
    ? 'no_data'
    : value < range.low
      ? 'low'
      : value > range.high
        ? 'high'
        : 'in_range'

function fromBaseline(
  key: SignalKey,
  tonight: HealthDayInput | null,
  b: BaselineState,
): VitalReading {
  const k = HEALTH_MONITOR.rangeSigmas
  const raw = signalValue(tonight, key)
  if (!isUsable(b)) {
    const value = raw == null ? null : key === 'hrv' ? Math.exp(raw) : raw
    return { key, value, range: null, rangeSource: null, status: 'no_data' }
  }
  let low = b.baseline - k * sigma(b)
  let high = b.baseline + k * sigma(b)
  let value = raw
  if (key === 'hrv') {
    low = Math.exp(low)
    high = Math.exp(high)
    value = raw == null ? null : Math.exp(raw)
  }
  // SpO2 is one-sided: never high, and low below the floor even inside the personal range.
  if (key === 'spo2') [low, high] = [Math.max(low, HEALTH_MONITOR.spo2FloorPct), 100]
  const range = { low, high }
  return { key, value, range, rangeSource: 'baseline', status: status(value, range) }
}

/**
 * @param tonight the row being shown (the night ending on the scored date), or null.
 * @param baselines each signal's baseline from the nights before it.
 */
export function healthMonitor(
  tonight: HealthDayInput | null,
  baselines: Record<SignalKey, BaselineState>,
): HealthMonitorResult {
  const vitals: VitalReading[] = (['restingHr', 'hrv', 'breathing', 'spo2'] as const).map((key) =>
    fromBaseline(key, tonight, baselines[key]),
  )
  const skin = skinTempDeviation(tonight, baselines.skinTemp)
  if (skin) {
    const half = HEALTH_MONITOR.rangeSigmas * skin.sigma
    const range = { low: -half, high: half }
    vitals.push({
      key: 'skinTemp',
      value: skin.dev,
      range,
      rangeSource: skin.source === 'google' ? 'google' : 'baseline',
      status: status(skin.dev, range),
    })
  } else {
    vitals.push({ key: 'skinTemp', value: null, range: null, rangeSource: null, status: 'no_data' })
  }
  return {
    vitals,
    inRange: vitals.filter((v) => v.status === 'in_range').length,
    flagged: vitals.filter((v) => v.status === 'high' || v.status === 'low').length,
    measured: vitals.filter((v) => v.status !== 'no_data').length,
  }
}
