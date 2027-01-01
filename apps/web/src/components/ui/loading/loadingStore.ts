// What is loading now, for the one hourglass in the middle of the screen (LoadingOverlay.tsx). Every screen that waits says so with
// <Loading /> or useLoading(); however many wait at once, one hourglass shows, and only when the wait is long enough to notice.

/** A wait shorter than this (ms) shows nothing */
export const DELAY = 250
/** A wait that starts this soon (ms) after the last one ended is the same wait: a page's requests, one after the other. Only a few frames:
 *  once all is loaded the page shows at once */
export const GRACE = 30

/** waiting: loading, not shown yet; shown: the hourglass is on the screen */
export type LoadingPhase = 'idle' | 'waiting' | 'shown'

export function createLoadingStore() {
  let phase: LoadingPhase = 'idle'
  let count = 0
  let startedAt = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const listeners = new Set<() => void>()

  const go = (next: LoadingPhase) => {
    if (phase === next) return
    phase = next
    for (const listener of listeners) listener()
  }
  const after = (ms: number, run: () => void) => {
    clearTimeout(timer)
    timer = setTimeout(run, ms)
  }
  const wait = () => {
    startedAt = Date.now()
    go('waiting')
    after(DELAY, () => go('shown'))
  }
  return {
    /** Something is loading, until the function it returns is called. `now`: the page itself waits, so nothing of it shows: no delay */
    begin(now = false): () => void {
      count++
      if (now) {
        clearTimeout(timer)
        go('shown')
      } else if (phase === 'idle') wait()
      else if (phase === 'waiting' && count === 1) after(Math.max(0, DELAY - (Date.now() - startedAt)), () => go('shown'))
      else if (phase === 'shown') clearTimeout(timer)
      let ended = false
      return () => {
        if (ended) return
        ended = true
        count--
        if (count === 0) after(GRACE, () => go('idle'))
      }
    },
    phase: () => phase,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
  }
}

export const loadingStore = createLoadingStore()

/**
 * The percentage after `ms` of waiting. The server doesn't say how far a request is, so it is an estimate: quick at first, slower and
 * slower, never 100 before all is really loaded.
 */
export const percentAfter = (ms: number) => Math.min(99, 99 * (1 - Math.exp(-ms / 1800)))
