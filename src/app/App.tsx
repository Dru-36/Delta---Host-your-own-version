import { useEffect } from 'react'
import { RouterProvider } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { SignInScreen } from '../features/settings/SignInScreen'
import { seedExercises } from '../db/seed'
import { startSync } from '../sync'
import { startHealthSync } from '../features/health/sync'
import { router } from './router'
import { Welcome } from './Welcome'

export function App() {
  const auth = useAuth()
  const signedIn = auth.status === 'signed-in'

  useEffect(() => {
    // Seed first so the library is queued for upload in the same first sync.
    if (signedIn)
      void seedExercises().finally(() => {
        startSync()
        startHealthSync()
      })
  }, [signedIn])

  return (
    <>
      {auth.status === 'signed-out' ? <SignInScreen error={auth.error} /> : signedIn && <RouterProvider router={router} />}
      <Welcome />
    </>
  )
}
