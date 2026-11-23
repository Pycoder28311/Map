import { useEffect, useRef } from 'react'
import { useSession } from '../lib/auth-client'
import { clearDraftsOnUserChange, setDraftUser } from '../lib/crud/draft'
import { clearPrivateCache } from '../lib/query'

/**
 * Empties the React cache whenever the signed-in user changes — sign-out, account deletion, or
 * another account signing in — so nobody ever sees data cached for the previous user. Also says whose
 * form drafts (lib/crud/draft.ts) may be read and written.
 */
export function ClearCacheOnUserChange() {
  const { data, isPending } = useSession()
  const previous = useRef<string | null | undefined>(undefined)
  const current = data?.user.id ?? null
  useEffect(() => {
    if (isPending) return
    if (previous.current !== undefined && previous.current !== current) {
      clearPrivateCache()
      clearDraftsOnUserChange(current) // lib/crud/draft.ts: other users' drafts go; at sign-out all but "kept" ones
    }
    previous.current = current
    setDraftUser(current) // whose drafts new forms read and write
  }, [current, isPending])
  return null
}
