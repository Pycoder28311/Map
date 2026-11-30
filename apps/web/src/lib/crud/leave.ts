// Asks before leaving a form with unsaved changes: links inside the site (React Router's
// useBlocker, needs the data router of main.tsx) and reload / closing the tab (beforeunload).
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { useBlocker, type BlockerFunction } from 'react-router'

/**
 * @param when     ask while this is true (the form has unsaved changes)
 * Returns the blocker (state 'blocked' = waiting for Leave / Stay) and `allowNextLeave()`, for
 * leaving on purpose: after a save, Cancel, or a refused save that goes to sign-in.
 */
export function useLeaveWarning(when: boolean) {
  const active = useRef(when)
  const allowed = useRef(false)
  useLayoutEffect(() => {
    active.current = when
    if (!when) allowed.current = false // a new change asks again
  }, [when])

  const blocker = useBlocker(
    useCallback<BlockerFunction>(
      ({ currentLocation, nextLocation }) =>
        active.current && !allowed.current && currentLocation.pathname + currentLocation.search !== nextLocation.pathname + nextLocation.search,
      [],
    ),
  )

  useEffect(() => {
    if (!when) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (allowed.current) return
      e.preventDefault()
      e.returnValue = '' // older browsers need it set to show their prompt
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [when])

  const allowNextLeave = useCallback(() => {
    allowed.current = true
  }, [])

  return { blocker, allowNextLeave }
}
