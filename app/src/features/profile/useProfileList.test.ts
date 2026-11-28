import type { Page, ProfileObject } from '@map/shared'
import { describe, expect, it, vi } from 'vitest'
import type { Saved } from '../articles/save/savedStore'
import { createPager, type FetchPage } from './pager'
import { matchPeople } from './people'
import { savedPage } from './savedPage'
import { OBJECT_TABS, startTabs, swapTab } from './tabSwap'

const settle = () => new Promise((r) => setTimeout(r, 0))

/** A list of `total` numbers served `limit` at a time with a cursor, counting the reads */
function server(total: number) {
  const reads: (string | null)[] = []
  const fetch: FetchPage<number> = async ({ cursor, limit }) => {
    reads.push(cursor)
    const from = cursor ? Number(cursor) : 0
    const items = Array.from({ length: Math.min(limit, total - from) }, (_, i) => from + i)
    return { items, nextCursor: from + limit < total ? String(from + limit) : null }
  }
  return { fetch, reads }
}

describe('pager (every profile tab)', () => {
  it('reads the first page, then Next reads on; Previous and Next back read nothing', async () => {
    const { fetch, reads } = server(7)
    const pager = createPager(fetch, 3)
    expect(pager.get().status).toBe('loading')
    await settle()
    expect(pager.get()).toMatchObject({ index: 0, items: [0, 1, 2], status: 'ready', hasPrevious: false, hasNext: true })
    await pager.next()
    await pager.next()
    expect(pager.get()).toMatchObject({ index: 2, items: [6], hasNext: false, hasPrevious: true })
    expect(reads).toEqual([null, '3', '6'])
    pager.previous()
    pager.previous()
    expect(pager.get()).toMatchObject({ index: 0, items: [0, 1, 2] })
    await pager.next()
    expect(pager.get().items).toEqual([3, 4, 5])
    expect(reads).toHaveLength(3)
    // Nothing after the last page
    await pager.next()
    await pager.next()
    expect(reads).toHaveLength(3)
  })

  it('one page: neither Previous nor Next', async () => {
    const pager = createPager(server(2).fetch, 3)
    await settle()
    expect(pager.get()).toMatchObject({ items: [0, 1], hasPrevious: false, hasNext: false })
  })

  it('a failed read keeps the page shown and says why; Try again reads it again', async () => {
    let fail = false
    const { fetch } = server(6)
    const pager = createPager<number>(async (args) => {
      if (fail) throw new Error('Offline')
      return fetch(args)
    }, 3)
    await settle()
    fail = true
    await pager.next()
    expect(pager.get()).toMatchObject({ index: 0, items: [0, 1, 2], status: 'error', error: 'Offline' })
    fail = false
    await pager.retry()
    expect(pager.get()).toMatchObject({ index: 1, items: [3, 4, 5], status: 'ready' })
  })

  it('a pager given up (the tab changed) shows nothing of a read that ends after', async () => {
    let finish: (p: Page<number>) => void = () => {}
    const pager = createPager<number>(() => new Promise((r) => (finish = r)), 3)
    const seen = vi.fn()
    pager.subscribe(seen)
    pager.dispose()
    finish({ items: [1], nextCursor: null })
    await settle()
    expect(seen).not.toHaveBeenCalled()
    expect(pager.get().status).toBe('loading')
  })
})

describe('saved page (the Saved tab)', () => {
  const card = (key: string, title = key): ProfileObject => {
    const [panel, id] = key.split(':')
    const type = ({ article: 'articles', map: 'maps', project: 'projects', folder: 'folders' } as const)[panel as 'article']
    return { type, id: Number(id), title, preview: '', createdAt: '', owner: { id: 'o', name: 'O', image: null }, mine: false }
  }
  // Newest first: a later savedAt first
  const saved: Saved[] = ['article:1', 'map:2', 'note:9', 'article:3', 'folder:4', 'article:5'].map((key, i) => ({ key, savedAt: `2026-01-0${9 - i}` }))
  const gone = new Set(['article:3'])
  const batch = vi.fn(async (keys: string[]) => keys.filter((k) => !gone.has(k)).map((k) => card(k, k === 'folder:4' ? 'Old Maps' : `t ${k}`)))

  it('pages the saved keys by their date, skipping what cannot be shown, and forgets what is gone', async () => {
    const forgot: string[] = []
    const forget = (keys: string[]) => forgot.push(...keys)
    const first = await savedPage(saved, { cursor: null, limit: 2 }, batch, forget)
    expect(first.items.map((c) => `${c.type}:${c.id}`)).toEqual(['articles:1', 'maps:2'])
    const second = await savedPage(saved, { cursor: first.nextCursor, limit: 2 }, batch, forget)
    // article:3 is gone: the page is filled from the next keys
    expect(second.items.map((c) => `${c.type}:${c.id}`)).toEqual(['folders:4', 'articles:5'])
    expect(second.nextCursor).toBeNull()
    expect(forgot).toEqual(['article:3'])
    // The note key was never asked for
    expect(batch.mock.calls.flat(2)).not.toContain('note:9')
  })

  it('searches the titles of all of them', async () => {
    const page = await savedPage(saved, { q: 'old', cursor: null, limit: 3 }, batch, () => {})
    expect(page).toEqual({ items: [expect.objectContaining({ title: 'Old Maps' })], nextCursor: null })
  })
})

describe('tab swap', () => {
  it('the clicked button becomes the title and the title takes its slot; the others stay', () => {
    const start = startTabs()
    expect(start).toEqual({ current: 'saved', slots: ['liked', 'comments', 'public', 'shared'] })
    const next = swapTab(start, 2)
    expect(next).toEqual({ current: 'public', slots: ['liked', 'comments', 'saved', 'shared'] })
    const back = swapTab(next, 2)
    expect(back).toEqual(start)
    // Always the five tabs, once each
    const twice = swapTab(swapTab(start, 0), 3)
    expect([twice.current, ...twice.slots].sort()).toEqual([...OBJECT_TABS].sort())
    expect(swapTab(start, 9)).toBe(start)
  })
})

describe('people search', () => {
  it('names containing the search, case not counting', () => {
    const people = ['Sofia Andreou', 'Maria Dimou', 'Andreas'].map((name, i) => ({ id: i, user: { id: String(i), name, image: null }, since: '', mutual: false }))
    expect(matchPeople(people, ' andre ').map((p) => p.user.name)).toEqual(['Sofia Andreou', 'Andreas'])
    expect(matchPeople(people, '')).toHaveLength(3)
  })
})
