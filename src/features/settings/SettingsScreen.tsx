import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { signOut } from '../../auth/useAuth'
import { supabase } from '../../auth/supabase'
import { ChevronRight } from '../../components/icons'
import { PageHeader } from '../../components/PageHeader'
import { btn, card, chip } from '../../components/ui'
import { useRejectedChanges } from '../../db/queries'
import { retryRejectedChanges } from '../../sync'
import { HealthSyncLine } from '../health/HealthSyncLine'
import { GymSection, ProfileSection } from './ProfileSettings'
import { useThemePref, setThemePref, type ThemePref } from '../../app/theme'
import { exportCsvZip, exportJson } from './exportData'

export function SettingsScreen() {
  const rejected = useRejectedChanges()

  return (
    <div className="flex flex-col gap-[18px]">
      <PageHeader title="Settings" backTo="/" />
      {rejected.length > 0 && (
        <section className={`${card} flex flex-col gap-2`} role="alert">
          <span className="font-semibold text-danger">
            {rejected.length === 1 ? '1 change' : `${rejected.length} changes`} not synced
          </span>
          <p className="text-sm text-muted">
            The cloud refused {rejected.length === 1 ? 'this change' : 'these changes'}, so {rejected.length === 1 ? 'it is' : 'they are'} only on this
            phone. Everything else keeps syncing. Last error: {rejected[0]!.error}
          </p>
          <button className={btn.secondary} onClick={() => void retryRejectedChanges()}>
            Try again
          </button>
        </section>
      )}
      <AppearanceSection />
      <section className={`${card} flex flex-col gap-2`} aria-label="Your data">
        <h2 className="eyebrow">Export your data</h2>
        <p className="text-sm text-muted">
          A full copy of everything on this phone. Keep one somewhere safe now and then: the free cloud plan has no backups.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button className={btn.secondary} onClick={() => void exportJson()}>
            JSON
          </button>
          <button className={btn.secondary} onClick={() => void exportCsvZip()}>
            CSV (zip)
          </button>
        </div>
      </section>

      <ProfileSection />
      <GymSection />

      {supabase && <GoogleHealthSection />}

      <section className={`${card} py-1.5`}>
        <Link to="/settings/deleted" className="press flex min-h-12 w-full items-center justify-between text-[15px]">
          <span>Recently deleted</span>
          <ChevronRight className="size-5 text-muted" />
        </Link>
      </section>
      {supabase && (
        <button className="press min-h-11 self-center px-4 text-[15px] font-semibold text-fg" onClick={() => void signOut()}>
          Sign out
        </button>
      )}
      {!supabase && (
        <p className="text-sm text-muted">
          Running in local-only mode. Add the Supabase keys to <code>.env</code> to enable sign-in and sync.
        </p>
      )}
    </div>
  )
}

const THEMES: { id: ThemePref; label: string; hint: string }[] = [
  { id: 'system', label: 'System', hint: 'Automatic' },
  { id: 'light', label: 'Light', hint: 'Clinical' },
  { id: 'dark', label: 'Dark', hint: 'Lab Night' },
]

/** System, Clinical (light) or Lab Night (dark). */
function AppearanceSection() {
  const pref = useThemePref()
  return (
    <section className={`${card} flex flex-col gap-3`} aria-label="Appearance">
      <h2 className="eyebrow">Appearance</h2>
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Theme">
        {THEMES.map((t) => (
          <button key={t.id} type="button" aria-pressed={pref === t.id} className={`${chip(pref === t.id)} flex min-h-14 flex-col items-center justify-center py-1.5`} onClick={() => setThemePref(t.id)}>
            <span>{t.label}</span>
            <span className="text-[11px] font-medium opacity-75">{t.hint}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

/** `food`: the grant covers the Fitbit food log; a Worker from before phase 2 doesn't send it. */
type HealthStatus = { state: 'loading' } | { state: 'unavailable' } | { state: 'ready'; connected: boolean; connectedAt?: string; food?: boolean }

const RETURN_MESSAGES: Record<string, string> = {
  connected: 'Google Health connected.',
  denied: 'Google Health wasn’t connected: access was declined.',
  state: 'That sign-in link expired. Try Connect again.',
  no_refresh: 'Google didn’t grant lasting access. Try Connect again.',
}

/** Calls a /api/health endpoint with the Supabase session token, which the Worker checks. */
async function healthApi<T>(path: string, method: 'GET' | 'POST' = 'GET'): Promise<T> {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token
  if (!token) throw new Error('Not signed in')
  const res = await fetch(`/api/health/${path}`, { method, headers: { Authorization: `Bearer ${token}` } })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (await res.json()) as T
}

/** Google Health (Fitbit): connect, see whether it's connected, disconnect. The token stays in the Worker. */
function GoogleHealthSection() {
  const [params, setParams] = useSearchParams()
  const [status, setStatus] = useState<HealthStatus>({ state: 'loading' })
  const [busy, setBusy] = useState(false)
  // Coming back from Google's consent screen: show the result once, then tidy the URL.
  const [note, setNote] = useState<string | null>(() => {
    const result = params.get('health')
    if (!result) return null
    if (result === 'connected') return RETURN_MESSAGES.connected!
    return RETURN_MESSAGES[params.get('reason') ?? ''] ?? 'Couldn’t connect Google Health. Try again.'
  })
  useEffect(() => {
    if (params.has('health')) setParams({}, { replace: true })
  }, [params, setParams])

  useEffect(() => {
    let live = true
    healthApi<{ connected: boolean; connectedAt?: string; food?: boolean }>('status')
      .then((s) => live && setStatus({ state: 'ready', ...s }))
      .catch(() => live && setStatus({ state: 'unavailable' }))
    return () => {
      live = false
    }
  }, [])

  const connect = async () => {
    setBusy(true)
    try {
      const { url } = await healthApi<{ url: string }>('connect', 'POST')
      window.location.assign(url)
    } catch {
      setNote('Couldn’t reach the server. Try again when online.')
      setBusy(false)
    }
  }

  const disconnect = async () => {
    setBusy(true)
    try {
      setStatus({ state: 'ready', ...(await healthApi<{ connected: boolean }>('disconnect', 'POST')) })
      setNote('Google Health disconnected.')
    } catch {
      setNote('Couldn’t disconnect. Try again when online.')
    } finally {
      setBusy(false)
    }
  }

  const connected = status.state === 'ready' && status.connected
  const since = status.state === 'ready' && status.connectedAt ? new Date(status.connectedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : null
  return (
    <section className={`${card} flex flex-col gap-2`} aria-label="Google Health">
      <h2 className="eyebrow">Google Health</h2>
      <div className="flex items-center gap-2.5">
        <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${connected ? 'bg-beat' : 'bg-ghost'}`} />
        <span className="text-[15px] font-semibold">
          {status.state === 'loading' ? '…' : status.state === 'unavailable' ? 'Unavailable' : connected ? `Connected${since ? ` · ${since}` : ''}` : 'Not connected'}
        </span>
      </div>
      <p className="text-sm text-muted">Sleep, recovery and activity from your Fitbit, read-only.</p>
      {connected && <HealthSyncLine />}
      {note && (
        <p className="text-sm" role="status">
          {note}
        </p>
      )}
      {connected && status.state === 'ready' && status.food === false && (
        <div className="flex flex-col gap-2.5 py-1">
          <p className="text-[15px] leading-snug">
            Delta can now read your <b>Fitbit food log</b>, to show calories eaten against burned. Google needs you to allow it once.
          </p>
          <button className={btn.primary} disabled={busy} onClick={() => void connect()}>
            Allow food log
          </button>
          <p className="text-xs text-muted">Opens Google’s consent screen with one extra permission, read-only. Nothing else changes.</p>
        </div>
      )}
      {status.state === 'ready' &&
        (connected ? (
          <button className={btn.danger} disabled={busy} onClick={() => void disconnect()}>
            Disconnect
          </button>
        ) : (
          <button className={btn.secondary} disabled={busy} onClick={() => void connect()}>
            Connect
          </button>
        ))}
    </section>
  )
}
