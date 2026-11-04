import type { Db } from '../db'
import { authEvent } from '../db/schema'

export type AuthEventType = (typeof authEvent.$inferInsert)['type']

export type AuthEventInput = {
  userId: string | null
  type: AuthEventType
  detail?: string | null
  ip?: string | null
  userAgent?: string | null
}

/** Writes one security-log row. Called in the background: a failure is logged, never shown to the user */
export async function logAuthEvent(db: Db, event: AuthEventInput) {
  try {
    await db.insert(authEvent).values({
      id: crypto.randomUUID(),
      userId: event.userId,
      type: event.type,
      detail: event.detail ?? null,
      ip: event.ip ?? null,
      userAgent: event.userAgent ? event.userAgent.slice(0, 300) : null,
    })
  } catch (err) {
    console.error('Could not write the security log:', err instanceof Error ? err.message : err)
  }
}

/** The sign-in method, from the Better Auth endpoint that created the session */
export function signInMethod(path: string | undefined): string {
  if (!path) return 'unknown'
  if (path.startsWith('/callback/')) return path.slice('/callback/'.length) // e.g. google
  if (path === '/sign-in/email-otp') return 'email-code'
  if (path === '/verify-email') return 'email-link'
  if (path === '/sign-in/email' || path === '/sign-up/email') return 'password'
  return path.replace(/^\//, '')
}
