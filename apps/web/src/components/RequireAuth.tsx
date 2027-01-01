import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useSession } from '../lib/auth-client'
import { ErrorPage } from './ErrorPage'
import Loading from './ui/loading/Loading'

/**
 * Shows `children` only to signed-in users; others go to /auth/sign-in and come back afterwards.
 * Display only: every API request is checked again on the server. Admin pages use RequireAdmin.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { data, isPending, error } = useSession()
  const location = useLocation()
  // (Map: only the loading hourglass while the session loads, so the sign-in page doesn't flash)
  if (isPending) return <Loading now />
  // Map (docs/plans/53): the session request itself failed (429 too many requests, the server or the connection down): that is not
  // "signed out", so the page says so (with its own "Try again") instead of sending a signed-in user to the sign-in page
  if (!data && error && error.status !== 401) return <ErrorPage status={error.status || 0} />
  if (!data) return <Navigate to={`/auth/sign-in?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  return <>{children}</>
}
