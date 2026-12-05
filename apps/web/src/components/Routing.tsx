import { Navigate, useLocation } from 'react-router-dom'
import { ErrorPage } from './ErrorPage'

/** Map's old sign-in addresses (links in emails sent before docs/plans/52) that are now BackendFormat's /auth/… */
export const MOVED_AUTH_PAGES = ['sign-in', 'sign-up', 'forgot-password', 'reset-password', 'account'] as const

/** Old addresses → /auth/…, keeping ?token=… etc. (links in emails sent before the move) */
export function MovedTo({ path }: { path: string }) {
  const { search, hash } = useLocation()
  return <Navigate to={path + search + hash} replace />
}

/** Any address the site doesn't have (the last route in main.tsx) */
export function NotFound() {
  return <ErrorPage status={404} />
}
