// THE rule for "this session may use admin power", shared by the API and the website.
// The API is the judge: the admin routes (middleware/auth.ts → requireAdmin), the CRUD system
// (lib/crud/routes.ts) and Better Auth's own /admin/* endpoints (auth/options.ts → hooks.before)
// check it on every request, with the user and session read fresh from D1.
// The website uses the SAME rule only to show or hide things (lib/admin-status.ts), from its
// session copy (up to site.session.cookieCacheSeconds old). Keep it in this one place.

import { site } from './site'

/**
 * How long an admin session keeps admin power after its sign-in. Normal sessions last 7 days; an
 * admin signs in with a passkey again after this, so a stolen or forgotten admin session soon expires.
 */
export const ADMIN_SESSION_MAX_AGE_MS = site.admin.passkeySessionHours * 60 * 60 * 1000

/** The user fields the check reads (role and bans come from Better Auth's admin plugin) */
export type AdminCheckUser = {
  id: string
  role?: string | null
  banned?: boolean | null
  banExpires?: Date | string | number | null
}

/** The session fields the check reads (strongAuth is set ONLY by a passkey sign-in: apps/api auth/options.ts) */
export type AdminCheckSession = {
  strongAuth?: boolean | null
  impersonatedBy?: string | null
  createdAt: Date | string | number
}

/**
 * True only when ALL of these hold:
 *  1. the role is exactly "admin" (the API passes a user read from D1, not the cookie copy)
 *  2. not banned (or the ban has ended)
 *  3. not an impersonation session
 *  4. the session was created by a passkey sign-in with user verification (Face ID, fingerprint, PIN)
 *  5. the sign-in was less than site.admin.passkeySessionHours (12) hours ago
 * Anything missing or odd → false (fail closed).
 */
export function isActiveAdmin(
  user: AdminCheckUser | null | undefined,
  session: AdminCheckSession | null | undefined,
  now = Date.now(),
): boolean {
  if (!user || !session) return false
  if (user.role !== 'admin') return false
  if (user.banned) {
    const ends = user.banExpires == null ? NaN : new Date(user.banExpires).getTime()
    if (!(ends <= now)) return false // banned forever, or the ban hasn't ended yet
  }
  if (session.impersonatedBy) return false
  if (session.strongAuth !== true) return false
  const created = new Date(session.createdAt).getTime()
  if (!Number.isFinite(created) || now - created >= ADMIN_SESSION_MAX_AGE_MS || created > now + 60_000) return false
  return true
}
