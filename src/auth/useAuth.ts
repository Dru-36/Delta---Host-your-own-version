import { useEffect, useState } from 'react'
import { claimLocalRows, LOCAL_USER_ID } from '../db/claim'
import { setCurrentUserId } from '../db/repo'
import { ownerEmail, supabase } from './supabase'

// The last signed-in user is cached so the app opens signed-in with no connection,
// even if the stored Supabase session can't be refreshed yet.
const CACHE_KEY = 'tracker:user'
const LOCAL_USER = { id: LOCAL_USER_ID, email: 'local' }

interface User {
  id: string
  email: string
}

export type AuthState =
  | { status: 'loading' }
  | { status: 'signed-out'; error?: string }
  | { status: 'signed-in'; user: User; localOnly: boolean }

function readCache(): User | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    return raw ? (JSON.parse(raw) as User) : null
  } catch {
    return null
  }
}

function signedIn(user: User, localOnly = false): AuthState {
  setCurrentUserId(user.id)
  return { status: 'signed-in', user, localOnly }
}

export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>(() => {
    if (!supabase) return signedIn(LOCAL_USER, true)
    const cached = readCache()
    return cached ? signedIn(cached) : { status: 'loading' }
  })

  useEffect(() => {
    if (!supabase) return
    const client = supabase

    const apply = (user: { id: string; email?: string } | null | undefined) => {
      if (!user) {
        // Offline with a cached user: stay signed in; the session refreshes when back online.
        const cached = readCache()
        if (cached && !navigator.onLine) return setState(signedIn(cached))
        localStorage.removeItem(CACHE_KEY)
        setCurrentUserId(null)
        return setState({ status: 'signed-out' })
      }
      const email = (user.email ?? '').toLowerCase()
      if (ownerEmail && email !== ownerEmail) {
        void client.auth.signOut()
        localStorage.removeItem(CACHE_KEY)
        setCurrentUserId(null)
        return setState({ status: 'signed-out', error: 'This app is private to its owner.' })
      }
      const u = { id: user.id, email }
      localStorage.setItem(CACHE_KEY, JSON.stringify(u))
      setState(signedIn(u))
      void claimLocalRows(u.id)
    }

    void client.auth.getSession().then(({ data }) => apply(data.session?.user))
    const { data } = client.auth.onAuthStateChange((_event, session) => apply(session?.user))
    return () => data.subscription.unsubscribe()
  }, [])

  return state
}

export async function signInWithGoogle() {
  if (!supabase) return
  await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  })
}

export async function signOut() {
  localStorage.removeItem(CACHE_KEY)
  await supabase?.auth.signOut()
}
