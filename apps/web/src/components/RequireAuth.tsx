import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useSession } from '../lib/auth-client'

/** Shows `children` only to signed-in users; others go to /sign-in and come back afterwards */
export function RequireAuth({ children, role }: { children: ReactNode; role?: 'admin' }) {
  const { data, isPending } = useSession()
  const location = useLocation()
  if (isPending) return <p className="p-6">Loading…</p>
  if (!data) return <Navigate to={`/sign-in?next=${encodeURIComponent(location.pathname)}`} replace />
  if (role && data.user.role !== role) return <p className="p-6">You don't have access to this page.</p>
  return <>{children}</>
}
