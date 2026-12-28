import { useSearchParams } from 'react-router-dom'
import { safeNext } from '../../lib/next'

/** Where to go after signing in (?next=…, default the Dashboard), and `withNext`: another sign-in page's address that keeps it */
export function useNext() {
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'), '/dashboard')
  return { next, withNext: (path: string) => `${path}?next=${encodeURIComponent(next)}` }
}
