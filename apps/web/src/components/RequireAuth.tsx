import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useSession } from '../lib/auth-client'

/**
 * Shows `children` only to signed-in users; others go to /auth/sign-in and come back afterwards.
 * Display only: every API request is checked again on the server.
 */
export function RequireAuth({ children, role }: { children: ReactNode; role?: 'admin' }) {
  const { data, isPending } = useSession()
  const location = useLocation()
  if (isPending) return <p>Loading…</p>
  if (!data) return <Navigate to={`/auth/sign-in?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  if (role && data.user.role !== role) return <p>You don't have access to this page.</p>
  return <>{children}</>
}
