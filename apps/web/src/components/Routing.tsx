import { Navigate, useLocation } from 'react-router'
import { ErrorPage } from './ErrorPage'

/** Old addresses → /auth/…, keeping ?token=… etc. (links in emails sent before the move) */
export function MovedTo({ path }: { path: string }) {
  const { search, hash } = useLocation()
  return <Navigate to={path + search + hash} replace />
}

/** Any address the site doesn't have (the last route in main.tsx) */
export function NotFound() {
  return <ErrorPage status={404} />
}
