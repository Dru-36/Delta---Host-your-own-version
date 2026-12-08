// The app's only server code: an AI endpoint for reading meal descriptions, and the Google
// Health (Fitbit) connection. Everything else is static assets; wrangler.jsonc sends only
// /api/* here (run_worker_first).
import { handleMealParse, type Env as MealEnv } from './handler'
import { handleCallback, handleConnect, handleDays, handleDisconnect, handleStatus, type HealthEnv } from './health'

export type Env = MealEnv & HealthEnv

const routes: Record<string, { method: 'GET' | 'POST'; handle: (request: Request, env: Env) => Promise<Response> }> = {
  '/api/meal-parse': { method: 'POST', handle: (r, e) => handleMealParse(r, e) },
  '/api/health/connect': { method: 'POST', handle: (r, e) => handleConnect(r, e) },
  '/api/health/callback': { method: 'GET', handle: (r, e) => handleCallback(r, e) },
  '/api/health/status': { method: 'GET', handle: (r, e) => handleStatus(r, e) },
  '/api/health/disconnect': { method: 'POST', handle: (r, e) => handleDisconnect(r, e) },
  '/api/health/days': { method: 'GET', handle: (r, e) => handleDays(r, e) },
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)
    const route = Object.hasOwn(routes, pathname) ? routes[pathname] : undefined
    if (route) {
      if (request.method !== route.method) return new Response(null, { status: 405, headers: { Allow: route.method } })
      return route.handle(request, env)
    }
    if (pathname.startsWith('/api/')) return new Response(null, { status: 404 })
    return env.ASSETS.fetch(request)
  },
}
