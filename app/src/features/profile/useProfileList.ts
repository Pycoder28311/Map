// The profile's lists (docs/plans/42): one hook for every tab. A tab, a search and a page size make one list (a pager, pager.ts): Previous
// and Next move through it, keeping the pages read; a change of any of the three starts it again.
import type { ExplorableName, MyComment, ProfileObject, SharedItem } from '@map/shared'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { exploreApi } from '../../lib/api/explore'
import { myLikes } from '../../lib/api/likes'
import { myComments, objectsBatch } from '../../lib/api/profile'
import { listShared } from '../../lib/api/shared'
import { savedStore } from '../articles/save/savedStore'
import { onAccepted } from '../inbox/inboxStore'
import { createPager, type FetchPage, type Pager, type PagerState } from './pager'
import { savedPage } from './savedPage'
import type { ObjectTab } from './tabSwap'

export type ProfileRow = { kind: 'object'; object: ProfileObject } | { kind: 'comment'; comment: MyComment }

const objects = (page: { items: ProfileObject[]; nextCursor: string | null }) => ({ items: page.items.map((object): ProfileRow => ({ kind: 'object', object })), nextCursor: page.nextCursor })

/** A shared row as a card: the list has its title and its owner's name (no picture, date or first words) */
const sharedObject = (s: SharedItem): ProfileObject => ({
  type: s.objectType as ExplorableName,
  id: s.objectId,
  title: s.title,
  preview: '',
  createdAt: '',
  owner: { id: `owner:${s.owner?.name ?? ''}`, name: s.owner?.name ?? 'Deleted user', image: null },
  mine: false,
})

/** Forgets saved keys whose objects are gone or no longer readable */
const forget = (keys: string[]) => savedStore.set(savedStore.get().filter((s) => !keys.includes(s.key)))

/** What a tab reads, a page at a time */
export function fetchTab(tab: ObjectTab, q: string | undefined): FetchPage<ProfileRow> {
  switch (tab) {
    case 'saved':
      return async ({ cursor, limit, signal }) => objects(await savedPage(savedStore.get(), { q, cursor, limit, signal }, objectsBatch, forget))
    case 'liked':
      return async ({ cursor, limit, signal }) => objects(await myLikes(q, { cursor, limit }, signal))
    case 'public':
      return async ({ cursor, limit, signal }) => objects(await exploreApi.list({ q, mine: true }, { cursor, limit }, signal))
    case 'shared':
      return async ({ cursor, limit, signal }) => {
        const page = await listShared({ cursor, limit }, signal, undefined, q)
        return objects({ items: page.items.map(sharedObject), nextCursor: page.nextCursor })
      }
    case 'comments':
      return async ({ cursor, limit, signal }) => {
        const page = await myComments(q, { cursor, limit }, signal)
        return { items: page.items.map((comment): ProfileRow => ({ kind: 'comment', comment })), nextCursor: page.nextCursor }
      }
  }
}

const LOADING: PagerState<never> = { index: 0, items: [], status: 'loading', error: null, hasPrevious: false, hasNext: false }
const noop = () => () => {}

/** A pager over `fetch` while `key` (what the list is: its tab and search) and `limit` stay the same; a new one when they change */
export function usePager<T>(fetch: FetchPage<T>, key: string, limit: number) {
  // The newest fetch (it holds the search): the pager reads through it
  const fetchRef = useRef(fetch)
  useLayoutEffect(() => {
    fetchRef.current = fetch
  })
  const [pager, setPager] = useState<Pager<T> | null>(null)
  useEffect(() => {
    const made = createPager<T>((args) => fetchRef.current(args), limit)
    setPager(made)
    return () => made.dispose()
  }, [key, limit])
  const state = useSyncExternalStore(pager?.subscribe ?? noop, pager?.get ?? (() => LOADING as PagerState<T>))
  return {
    ...state,
    next: () => void pager?.next(),
    previous: () => pager?.previous(),
    retry: () => void pager?.retry(),
  }
}

/** The objects section's list: the tab's rows, `limit` a page, searched with `q`. Shared is read again after I accept an invitation */
export function useProfileList(tab: ObjectTab, q: string | undefined, limit: number) {
  const [accepted, setAccepted] = useState(0)
  useEffect(() => (tab === 'shared' ? onAccepted(() => setAccepted((n) => n + 1)) : undefined), [tab])
  return usePager(fetchTab(tab, q), `${tab}|${q ?? ''}|${tab === 'shared' ? accepted : 0}`, limit)
}
