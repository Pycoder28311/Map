import { isActiveAdmin } from '@backendformat/shared'
import type { Context } from 'hono'
import { createMiddleware } from 'hono/factory'
import { getAuth, type SessionData, type SessionUser } from '../auth'
import type { Bindings } from '../bindings'
import { HttpError, notFound, unauthorized } from '../lib/errors'
import { logRefusal } from '../lib/refusals'

/** Base environment of every route: user/session are null when nobody is signed in */
export type AppEnv = {
  Bindings: Bindings
  Variables: { user: SessionUser | null; session: SessionData | null }
}

/** Environment after requireAuth: user/session are guaranteed */
export type AuthedEnv = {
  Bindings: Bindings
  Variables: { user: SessionUser; session: SessionData }
}

/**
 * The session of a request. Normally the signed cookie copy (no D1 read; site.session.cookieCacheSeconds). When that copy
 * says "admin", the session and user are read again from D1 (1 indexed read), so a removed role, a
 * ban or a revoked session stops admin power at once, not when the copy expires. Normal users: no change.
 */
export async function loadSession(c: Context<AppEnv>) {
  const auth = getAuth(c.env)
  const headers = c.req.raw.headers
  const data = await auth.api.getSession({ headers })
  if (data?.user.role !== 'admin') return data
  return auth.api.getSession({ headers, query: { disableCookieCache: true } })
}

/** Public routes: sets c.get('user') when signed in, null otherwise. Never rejects. */
export const optionalAuth = createMiddleware<AppEnv>(async (c, next) => {
  // already loaded for this request (e.g. requireAdmin before an admin table's routes): no second read
  if (c.get('user') !== undefined) return next()
  const data = await loadSession(c)
  c.set('user', data?.user ?? null)
  c.set('session', data?.session ?? null)
  await next()
})

/** Rejects requests without a valid session (401); otherwise exposes c.get('user') */
export const requireAuth = createMiddleware<AuthedEnv>(async (c, next) => {
  const data = await loadSession(c as unknown as Context<AppEnv>)
  if (!data) throw unauthorized()
  c.set('user', data.user)
  c.set('session', data.session)
  await next()
})

/** An admin whose session doesn't give admin power (not a passkey sign-in, or older than 12 hours) */
export const adminReauthRequired = () =>
  new HttpError(403, 'ADMIN_REAUTH_REQUIRED', 'Sign in with your passkey to use admin tools.')

/**
 * THE gate of every admin route (/api/admin/*, routes/admin.ts). The role and session are read fresh
 * from D1 (loadSession), then:
 *  - not signed in, or not an admin → 404, the same answer as a path that doesn't exist, so outsiders
 *    can't even tell admin routes are there;
 *  - an admin without admin power right now (no passkey sign-in in the last 12 hours, banned…) →
 *    403 ADMIN_REAUTH_REQUIRED, so the page asks for the passkey;
 *  - an active admin (isActiveAdmin, packages/shared/src/admin.ts) → the route runs.
 */
export const requireAdmin = createMiddleware<AuthedEnv>(async (c, next) => {
  const data = await loadSession(c as unknown as Context<AppEnv>)
  if (!data || data.user.role !== 'admin') {
    logRefusal(c.req.raw, 'admin_denied', 404, { signedIn: data ? 1 : 0 })
    throw notFound()
  }
  if (!isActiveAdmin(data.user, data.session)) {
    logRefusal(c.req.raw, 'admin_reauth', 403)
    throw adminReauthRequired()
  }
  c.set('user', data.user)
  c.set('session', data.session)
  await next()
})
