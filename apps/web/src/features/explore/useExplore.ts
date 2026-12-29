// The Explore pages' lists (docs/plans/41): the search lives in the page's address (?q=…), so a search can be shared and survives
// Back. A list's first page is read when the search changes (300 ms after the last key), Load more reads the next.
import type { ExplorableName, ExploreItem } from '@map/shared'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { exploreApi } from '../../lib/api/explore'

const DEBOUNCE_MS = 300

type List = { items: ExploreItem[]; cursor: string | null; status: 'loading' | 'ready' | 'error'; error: string | null; more: boolean }

const message = (e: unknown) => (e instanceof Error ? e.message : 'Could not load')

/** The search field and the address' ?q= */
export function useExploreSearch() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  // What is typed now (the address follows 300 ms after the last key)
  const [text, setText] = useState(q)

  useEffect(() => {
    if (text.trim() === q) return
    const id = window.setTimeout(() => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (text.trim()) next.set('q', text.trim())
          else next.delete('q')
          return next
        },
        { replace: true },
      )
    }, DEBOUNCE_MS)
    return () => window.clearTimeout(id)
  }, [text, q, setParams])

  return { q, text, setText }
}

/** One kind's public objects, `limit` at a time. A list is for one kind: give its component that kind as its key */
export function useExploreList(type: ExplorableName, q: string, limit: number) {
  const [list, setList] = useState<List>({ items: [], cursor: null, status: 'loading', error: null, more: false })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let live = true
    setList((l) => ({ ...l, status: 'loading', error: null }))
    exploreApi.list({ q: q || undefined, type }, { limit }).then(
      (page) => live && setList({ items: page.items, cursor: page.nextCursor, status: 'ready', error: null, more: false }),
      (e: unknown) => live && setList((l) => ({ ...l, status: 'error', error: message(e), more: false })),
    )
    return () => {
      live = false
    }
  }, [q, type, limit, attempt])

  const loadMore = async () => {
    if (!list.cursor || list.more) return
    setList((l) => ({ ...l, more: true }))
    try {
      const page = await exploreApi.list({ q: q || undefined, type }, { limit, cursor: list.cursor })
      setList((l) => ({ ...l, items: [...l.items, ...page.items], cursor: page.nextCursor, more: false }))
    } catch (e) {
      setList((l) => ({ ...l, more: false, error: message(e) }))
    }
  }

  return { ...list, loadMore, retry: () => setAttempt((a) => a + 1) }
}
