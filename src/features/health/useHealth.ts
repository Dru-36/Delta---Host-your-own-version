import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { supabase } from '../../auth/supabase'
import { db } from '../../db/db'
import { addDays, toLocalDate, type LocalDate } from '../../domain/dates'
import type { HealthDay } from '../../db/types'
import { scoreDay, scoreTrend, type HealthContext, type HealthProfile, type HealthScores, type TrendPoint } from '../../domain/health'
import { useProfile } from '../body/queries'
import { loadWeighIns } from '../body/ops'
import { useSessionHistory } from '../workout/queries'
import { useHealthDays } from './queries'
import { HEALTH_STATUS_KEY, isHealthSyncing, subscribeHealthSync } from './sync'

/** How far back rows are read for baselines; the scoring only looks at what it needs. */
const HISTORY_DAYS = 400

export interface HealthView {
  /** True until rows, profile and history have all loaded. */
  loading: boolean
  /** Any health_day row at all. */
  hasRows: boolean
  scores: HealthScores | null
  /** The stored rows, oldest first. */
  days: HealthDay[]
  /** The trend window ending on the date, oldest first. */
  trend: TrendPoint[]
}

export interface HealthInputs {
  /** The stored rows, oldest first. */
  days: HealthDay[]
  profile: HealthProfile
  context: HealthContext
}

/** The rows, profile and logged lifting the scoring reads; undefined until all have loaded. */
export function useHealthInputs(): HealthInputs | undefined {
  const from = addDays(toLocalDate(), -HISTORY_DAYS)
  const days = useHealthDays(from)
  const profile = useProfile()
  const weights = useLiveQuery(loadWeighIns)
  const history = useSessionHistory()

  return useMemo(() => {
    if (!days || profile === undefined || !weights || !history) return undefined
    const p: HealthProfile = {
      sex: profile?.sex ?? null,
      date_of_birth: profile?.date_of_birth ?? null,
      height_cm: profile?.height_cm ?? null,
      sleep_need_hours: profile?.sleep_need_min != null ? profile.sleep_need_min / 60 : null,
      weights,
    }
    const strengthMinutesByDate: Record<string, number> = {}
    for (const s of history) {
      const d = toLocalDate(new Date(s.session.started_at))
      strengthMinutesByDate[d] = (strengthMinutesByDate[d] ?? 0) + s.durationMs / 60000
    }
    return { days, profile: p, context: { strengthMinutesByDate } }
  }, [days, profile, weights, history])
}

/** Scores for `date` from the stored rows, the profile and logged lifting. Computed on every change, never stored. */
/** @param trend days of trend to score: true is 30, a number is that many, false none. */
export function useHealth(date: LocalDate, trend: boolean | number = false): HealthView {
  const trendDays = trend === true ? 30 : trend || 0
  const inputs = useHealthInputs()

  return useMemo(() => {
    if (!inputs) return { loading: true, hasRows: false, days: [], scores: null, trend: [] }
    const { days, profile, context } = inputs
    return {
      loading: false,
      hasRows: days.length > 0,
      days,
      scores: scoreDay(days, date, profile, context),
      trend: trendDays > 0 ? scoreTrend(days, date, trendDays, profile) : [],
    }
  }, [inputs, date, trendDays])
}

export interface HealthConnection {
  connected: boolean
  /** Whether the grant covers the Fitbit food log (added in phase 2; older grants need a reconnect). */
  food: boolean
}

const NOT_CONNECTED: HealthConnection = { connected: false, food: false }
let statusCache: HealthConnection | undefined

/**
 * Whether Google Health is connected, and with the food log: undefined while asking, not
 * connected in local-only mode or when the Worker can't be reached. One request per page load.
 */
export function useHealthStatus(): HealthConnection | undefined {
  const [status, setStatus] = useState<HealthConnection | undefined>(supabase ? statusCache : NOT_CONNECTED)
  useEffect(() => {
    if (!supabase || statusCache !== undefined) return
    let live = true
    void (async () => {
      let result = NOT_CONNECTED
      try {
        const token = (await supabase!.auth.getSession()).data.session?.access_token
        if (token) {
          const res = await fetch('/api/health/status', { headers: { Authorization: `Bearer ${token}` } })
          if (res.ok) {
            const body = (await res.json()) as { connected?: boolean; food?: boolean }
            result = { connected: body.connected === true, food: body.connected === true && body.food === true }
          }
        }
      } catch {
        // Offline: treat as not connected; stored rows still show the dials.
      }
      statusCache = result
      if (live) setStatus(result)
    })()
    return () => {
      live = false
    }
  }, [])
  return status
}

/** Whether Google Health is connected: undefined while asking (see useHealthStatus). */
export function useHealthConnected(): boolean | undefined {
  return useHealthStatus()?.connected
}

export interface SyncNote {
  at: string
  ok: boolean
  days?: number
  /** The last good run, kept through failures. */
  okAt?: string
  error?: string
}

/** The last health fetch, kept in meta by sync.ts. */
export function useHealthSyncNote(): SyncNote | null | undefined {
  return useLiveQuery(async () => {
    const v = (await db.meta.get(HEALTH_STATUS_KEY))?.value as { at?: string; ok?: boolean; days?: number; okAt?: string; error?: string } | undefined
    if (!v?.at) return null
    return {
      at: v.at,
      ok: v.ok === true,
      days: typeof v.days === 'number' ? v.days : undefined,
      // Runs from before okAt was kept: a good one was its own last good run.
      okAt: typeof v.okAt === 'string' ? v.okAt : v.ok === true ? v.at : undefined,
      error: typeof v.error === 'string' ? v.error : undefined,
    }
  })
}

/** True while a health fetch is running. */
export function useHealthSyncing(): boolean {
  return useSyncExternalStore(subscribeHealthSync, isHealthSyncing)
}
