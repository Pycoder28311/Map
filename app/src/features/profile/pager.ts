// A list shown a page at a time with Previous / Next (the profile's tabs, docs/plans/42). Pages read from the server are kept, so Previous,
// and Next back to a page seen already, read nothing. Plain code (no React): useProfileList.ts watches it.
import type { Page } from '@map/shared'

export type FetchPage<T> = (args: { cursor: string | null; limit: number; signal: AbortSignal }) => Promise<Page<T>>

export type PagerState<T> = {
  /** The page shown (0 is the first) */
  index: number
  items: T[]
  status: 'loading' | 'ready' | 'error'
  error: string | null
  hasPrevious: boolean
  hasNext: boolean
}

const message = (e: unknown) => (e instanceof Error ? e.message : 'Could not load')

export type Pager<T> = {
  get: () => PagerState<T>
  subscribe: (listener: () => void) => () => void
  next: () => Promise<void>
  previous: () => void
  retry: () => Promise<void>
  /** Stops a read under way (the tab or the search changed) */
  dispose: () => void
}

/** A pager over `fetch`, `limit` items a page; the first page is read at once */
export function createPager<T>(fetch: FetchPage<T>, limit: number): Pager<T> {
  const pages: T[][] = []
  // The cursor after each page read (null: it was the last)
  const after: (string | null)[] = []
  let index = 0
  let status: PagerState<T>['status'] = 'loading'
  let error: string | null = null
  const abort = new AbortController()
  let state: PagerState<T>
  const listeners = new Set<() => void>()

  const publish = () => {
    state = {
      index,
      items: pages[index] ?? [],
      status,
      error,
      hasPrevious: index > 0,
      hasNext: index < pages.length - 1 || (after[index] !== undefined && after[index] !== null),
    }
    listeners.forEach((l) => l())
  }

  /** Reads page `at` (the one after the last read) */
  async function read(at: number) {
    status = 'loading'
    error = null
    publish()
    try {
      const page = await fetch({ cursor: at === 0 ? null : after[at - 1], limit, signal: abort.signal })
      if (abort.signal.aborted) return
      pages[at] = page.items
      after[at] = page.nextCursor
      index = at
      status = 'ready'
    } catch (e) {
      if (abort.signal.aborted) return
      status = 'error'
      error = message(e)
    }
    publish()
  }

  publish()
  void read(0)

  return {
    get: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    async next() {
      if (status === 'loading' || !state.hasNext) return
      if (pages[index + 1]) {
        index += 1
        publish()
        return
      }
      await read(index + 1)
    },
    previous() {
      if (index === 0) return
      index -= 1
      status = 'ready'
      error = null
      publish()
    },
    retry: () => read(pages.length === 0 ? 0 : Math.min(index + 1, pages.length)),
    dispose() {
      abort.abort()
      listeners.clear()
    },
  }
}
