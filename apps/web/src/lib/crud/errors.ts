// CRUD errors → what the user reads. Only the server's own `message` (never internals) or a fixed
// text is shown. 401 and "sign in again with a passkey" are handled by useCrudErrorHandler.
import { useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { markAdminReauthRequired } from '../admin-status'
import { useSession } from '../auth-client'
import { safeNext } from '../next'
import { isApiError } from './request'

const GENERIC = 'Something went wrong. Please try again.'

const MESSAGES: Record<string, string> = {
  NETWORK_ERROR: 'Network error. Check your connection and try again.',
  UNAUTHORIZED: 'Please sign in again.',
  FORBIDDEN: "You can't do this.",
  ADMIN_REAUTH_REQUIRED: 'Sign in again with a passkey to continue.',
  NOT_FOUND: "This item doesn't exist any more.",
  ALREADY_EXISTS: 'This already exists.',
  HAS_RELATED_ITEMS: 'This has related items. Remove them first.',
  INVALID_REFERENCE: "A linked item doesn't exist any more.",
  PAYLOAD_TOO_LARGE: 'This is too large.',
  TOO_MANY_REQUESTS: 'Too many requests. Try again in a moment.',
  FORBIDDEN_ORIGIN: 'Request blocked. Reload the page and try again.',
}

/** A readable message for any error from the CRUD hooks ('' for none) */
export function crudErrorMessage(err: unknown): string {
  if (!err) return ''
  if (!isApiError(err)) return GENERIC
  if (err.status === 429) return MESSAGES.TOO_MANY_REQUESTS!
  if (MESSAGES[err.code]) return MESSAGES[err.code]!
  if (err.status >= 500) return GENERIC
  // VALIDATION_ERROR and other 4xx: the server's message is written for users
  return err.message || GENERIC
}

/** VALIDATION_ERROR "title: Too short" → { title: 'Too short' } (empty when it isn't one) */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!isApiError(err) || err.code !== 'VALIDATION_ERROR') return {}
  const m = /^([A-Za-z_$][\w$]*)(?:\.[\w$.]*)?: (.+)$/s.exec(err.message)
  return m ? { [m[1]!]: m[2]! } : {}
}

/**
 * Returns `handle(err)`: true when it took care of the error.
 * - 401: go to sign-in, and come back to this page afterwards
 * - 403 ADMIN_REAUTH_REQUIRED: this session is marked as not active (lib/admin-status.ts) and the
 *   session is reloaded, so RequireAdmin shows its passkey sign-in
 */
export function useCrudErrorHandler() {
  const navigate = useNavigate()
  const location = useLocation()
  const { data: session, refetch } = useSession()
  const sessionId = session?.session.id
  return useCallback(
    (err: unknown) => {
      if (!isApiError(err)) return false
      if (err.status === 401) {
        const next = safeNext(location.pathname + location.search + location.hash, '/')
        navigate(`/auth/sign-in?next=${encodeURIComponent(next)}`)
        return true
      }
      if (err.code === 'ADMIN_REAUTH_REQUIRED') {
        markAdminReauthRequired(sessionId)
        void refetch()
        return true
      }
      return false
    },
    [navigate, location.pathname, location.search, location.hash, sessionId, refetch],
  )
}
