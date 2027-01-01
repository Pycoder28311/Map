import { useEffect, useLayoutEffect, useState } from 'react'
import { loadingStore } from './loadingStore'

/**
 * While `active`, the app is loading: the hourglass shows in the middle of the screen if it takes long enough to notice.
 * `now`: it shows at once, before anything is painted, for a page that must not be seen while it loads
 */
export function useLoading(active: boolean, now = false) {
  useLayoutEffect(() => (active ? loadingStore.begin(now) : undefined), [active, now])
}

/**
 * True once what was loading when the component appeared is over (and stays true): what plays as a page appears waits for it, so it
 * isn't over behind the loading page
 */
export function useAppeared() {
  const [appeared, setAppeared] = useState(false)
  useEffect(() => {
    if (appeared) return
    let timer: ReturnType<typeof setTimeout> | undefined
    // a moment later: the loads that begin as the page mounts have begun by then
    const look = () => {
      clearTimeout(timer)
      timer = setTimeout(() => loadingStore.phase() === 'idle' && setAppeared(true), 0)
    }
    const stop = loadingStore.subscribe(look)
    look()
    return () => {
      stop()
      clearTimeout(timer)
    }
  }, [appeared])
  return appeared
}

/** Render it in place of what is still loading (it draws nothing there itself): the hourglass shows while it is mounted */
export default function Loading({ now = false }: { now?: boolean }) {
  useLoading(true, now)
  return null
}
