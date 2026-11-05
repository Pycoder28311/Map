import { useEffect, useRef } from 'react'
import { useSession } from '../lib/auth-client'
import { clearPrivateCache } from '../lib/query'

/**
 * Empties the React cache whenever the signed-in user changes — sign-out, account deletion, or
 * another account signing in — so nobody ever sees data cached for the previous user.
 */
export function ClearCacheOnUserChange() {
  const { data, isPending } = useSession()
  const previous = useRef<string | null | undefined>(undefined)
  const current = data?.user.id ?? null
  useEffect(() => {
    if (isPending) return
    if (previous.current !== undefined && previous.current !== current) clearPrivateCache()
    previous.current = current
  }, [current, isPending])
  return null
}
