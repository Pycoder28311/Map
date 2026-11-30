import { isActiveAdmin } from '@backendformat/shared'
import { useSyncExternalStore } from 'react'
import { useSession } from './auth-client'

/**
 * Sessions the server answered ADMIN_REAUTH_REQUIRED for. The site's session copy can be up to site.session.cookieCacheSeconds
 * old (and the 12 hours may end while a page is open), so when the server says "no", it wins: that
 * session is shown as not active until a new sign-in (a passkey sign-in makes a new session).
 */
const refused = new Set<string>()
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}
let version = 0

/** Called when an admin request answers 403 ADMIN_REAUTH_REQUIRED (lib/crud/errors.ts) */
export function markAdminReauthRequired(sessionId: string | undefined) {
  if (!sessionId || refused.has(sessionId)) return
  refused.add(sessionId)
  version++
  for (const fn of listeners) fn()
}

/**
 * What the signed-in user may do as admin, from the session every page already loads (no extra
 * request). The SAME rule the server applies (isActiveAdmin, packages/shared). Display only: the
 * server checks every admin request again with the user and session read fresh from D1.
 *  - isAdmin: the role is admin
 *  - adminActive: may use admin tools now (passkey sign-in < 12 hours ago, not banned…)
 *  - passkeySession: this session was made by a passkey sign-in (changing passkeys needs no password)
 */
export function useAdminStatus() {
  const { data, isPending } = useSession()
  useSyncExternalStore(subscribe, () => version)
  const user = data?.user
  const session = data?.session
  return {
    isPending,
    isAdmin: user?.role === 'admin',
    adminActive: !!session && !refused.has(session.id) && isActiveAdmin(user, session),
    passkeySession: session?.strongAuth === true,
  }
}
