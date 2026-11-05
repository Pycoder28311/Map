import { describe, expect, it } from 'vitest'
import { json, newUser, type PageOf } from './helpers'

type Note = { id: string; title: string; pinned: boolean; createdAt: string }

describe('cursor pages: first 20, then "Next" for the next 20, and so on', () => {
  it('walks 25 rows as 20 + 5, newest first, no duplicates, then nextCursor null', async () => {
    const u = await newUser('pg')
    for (let i = 1; i <= 25; i++) await u.post('/api/notes', { title: `n${String(i).padStart(2, '0')}`, pinned: i % 2 === 0 })

    const p1 = await json<PageOf<Note>>(await u.fetch('/api/notes'))
    expect(p1.items).toHaveLength(20)
    expect(p1.nextCursor).toBeTypeOf('string')
    const p2 = await json<PageOf<Note>>(await u.fetch(`/api/notes?cursor=${p1.nextCursor}`))
    expect(p2.items).toHaveLength(5)
    expect(p2.nextCursor).toBeNull()

    const all = [...p1.items, ...p2.items]
    expect(new Set(all.map((n) => n.id)).size).toBe(25)
    const times = all.map((n) => Date.parse(n.createdAt))
    expect(times).toEqual([...times].sort((a, b) => b - a)) // newest first

    // sort by title ascending, 10 per page
    const t1 = await json<PageOf<Note>>(await u.fetch('/api/notes?sort=title&limit=10'))
    const t2 = await json<PageOf<Note>>(await u.fetch(`/api/notes?sort=title&limit=10&cursor=${t1.nextCursor}`))
    expect([...t1.items, ...t2.items].map((n) => n.title)).toEqual(Array.from({ length: 20 }, (_, i) => `n${String(i + 1).padStart(2, '0')}`))

    // a filter + its own pages
    const pinned = await json<PageOf<Note>>(await u.fetch('/api/notes?pinned=true&limit=100'))
    expect(pinned.items).toHaveLength(12)
    expect(pinned.items.every((n) => n.pinned)).toBe(true)
  })

  it('same timestamps still page correctly (ties broken by id)', async () => {
    const u = await newUser('tie')
    for (let i = 0; i < 7; i++) await u.post('/api/notes', { title: 'same' })
    const seen: string[] = []
    let cursor: string | null = null
    do {
      const page: PageOf<Note> = await json<PageOf<Note>>(await u.fetch(`/api/notes?sort=title&limit=2${cursor ? `&cursor=${cursor}` : ''}`))
      seen.push(...page.items.map((n) => n.id))
      cursor = page.nextCursor
    } while (cursor)
    expect(seen).toHaveLength(7)
    expect(new Set(seen).size).toBe(7)
  })

  it("a cursor is only a position: using it can't show another user's rows", async () => {
    const alice = await newUser('ca')
    const bob = await newUser('cb')
    for (let i = 0; i < 3; i++) await alice.post('/api/notes', { title: `a${i}` })
    const page = await json<PageOf<Note>>(await alice.fetch('/api/notes?limit=1'))
    const bobView = await json<PageOf<Note>>(await bob.fetch(`/api/notes?limit=10&cursor=${page.nextCursor}`))
    expect(bobView.items).toEqual([])
    const forged = btoa(JSON.stringify({ v: 9e15, id: 'zzzz' })).replace(/=+$/, '')
    expect((await bob.fetch(`/api/notes?cursor=${forged}`)).status).toBe(200)
  })
})
