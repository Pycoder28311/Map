// The old number ids this browser kept, translated before the app reads them (docs/plans/51 P4): once per user, then never again.
// Until it is done (one request, or none when nothing is old) the signed-in frame waits; a failure lets the app go on (the old entries
// are then just not found) and is tried again on the next visit.
import { useEffect, useState, type ReactNode } from 'react'
import { needsLegacyStorage, translateLegacyStorage } from '../../lib/legacyIds'

export default function LegacyIds({ userId, children }: { userId: string | undefined; children: ReactNode }) {
  const [doneFor, setDoneFor] = useState<string | null>(null)
  const pending = !!userId && doneFor !== userId && needsLegacyStorage(userId)

  useEffect(() => {
    if (!userId || !pending) return
    let live = true
    translateLegacyStorage(userId)
      .catch((error) => console.error('Could not translate the old ids kept in this browser', error))
      .finally(() => live && setDoneFor(userId))
    return () => {
      live = false
    }
  }, [userId, pending])

  return pending ? null : <>{children}</>
}
