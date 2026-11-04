import { Link, Navigate, useLocation } from 'react-router'

/** Old addresses → /auth/…, keeping ?token=… etc. (links in emails sent before the move) */
export function MovedTo({ path }: { path: string }) {
  const { search, hash } = useLocation()
  return <Navigate to={path + search + hash} replace />
}

export function NotFound() {
  return (
    <main>
      <h1>Page not found</h1>
      <p>
        <Link to="/">Home</Link>
      </p>
    </main>
  )
}
