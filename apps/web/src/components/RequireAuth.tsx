import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useSession } from '../lib/auth-client'
import { texts } from '../lib/texts'

/**
 * Shows `children` only to signed-in users; others go to /auth/sign-in and come back afterwards.
 * Display only: every API request is checked again on the server. Admin pages use RequireAdmin.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { data, isPending } = useSession()
  const location = useLocation()
  if (isPending) return <p>{texts.common.loading}</p>
  if (!data) return <Navigate to={`/auth/sign-in?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  return <>{children}</>
}
