// Fixed multi-column orders (ListSpec `dir` + `then`, docs/crud.md): pinned rows first, then by position (ascending), then
// id; paged with cursors that carry every key. Example table: card (test/fixtures/schema.ts)
import { describe, expect, it } from 'vitest'
import { json, newUser, type PageOf } from './helpers'

type Card = { id: string; title: string; pinned: boolean }

/** Every page of a list, following nextCursor */
async function walk(u: Awaited<ReturnType<typeof newUser>>, path: string) {
  const all: Card[] = []
  let cursor: string | null = null
  let pages = 0
  do {
    const sep = path.includes('?') ? '&' : '?'
    const res = await u.fetch(`${path}${cursor ? `${sep}cursor=${cursor}` : ''}`)
    expect(res.status).toBe(200)
    const page: PageOf<Card> = await json<PageOf<Card>>(res)
    all.push(...page.items)
    cursor = page.nextCursor
    pages++
  } while (cursor && pages < 50)
  return all
}

describe('fixed multi-column order', () => {
  it('pinned first, then by position, then id — across pages, with ties', async () => {
    const u = await newUser('order')
    // positions with ties (same position in both groups and inside a group) and out of insert order
    const rows = [
      { title: 'u-c', pinned: false, position: 'c' },
      { title: 'p-b', pinned: true, position: 'b' },
      { title: 'u-a', pinned: false, position: 'a' },
      { title: 'p-a', pinned: true, position: 'a' },
      { title: 'u-b1', pinned: false, position: 'b' },
      { title: 'u-b2', pinned: false, position: 'b' },
      { title: 'p-c', pinned: true, position: 'c' },
      { title: 'u-a2', pinned: false, position: 'a' },
      { title: 'p-b2', pinned: true, position: 'b' },
    ]
    const created: (Card & { position: string })[] = []
    for (const r of rows) created.push({ ...(await json<Card>(await u.post('/api/cards', r))), position: r.position })

    // the expected order, computed independently: pinned DESC, position ASC, id ASC
    const expected = [...created]
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.position.localeCompare(b.position) || a.id.localeCompare(b.id))
      .map((c) => c.title)

    for (const limit of [1, 2, 3, 4, 100]) {
      const seen = await walk(u, `/api/cards?limit=${limit}`)
      expect(seen.map((c) => c.title), `limit ${limit}`).toEqual(expected)
    }
    // the same order when asked for explicitly
    expect((await walk(u, '/api/cards?sort=-pinned&limit=2')).map((c) => c.title)).toEqual(expected)
  })

  it("the request can't change a fixed order's direction", async () => {
    const u = await newUser('order-dir')
    expect((await u.fetch('/api/cards?sort=pinned')).status).toBe(400)
    // the table's other list keeps choosing its direction freely
    expect((await u.fetch('/api/cards?sort=createdAt')).status).toBe(200)
    expect((await u.fetch('/api/cards?sort=-createdAt')).status).toBe(200)
  })

  it('refuses a cursor that is not this list’s', async () => {
    const u = await newUser('order-cursor')
    for (let i = 0; i < 3; i++) await u.post('/api/cards', { title: `t${i}`, position: `p${i}` })
    const page = await json<PageOf<Card>>(await u.fetch('/api/cards?limit=1'))
    expect(page.nextCursor).toBeTypeOf('string')
    // a single-column cursor (another list's), a wrong number of values, garbage
    const other = await json<PageOf<Card>>(await u.fetch('/api/cards?sort=createdAt&limit=1'))
    for (const bad of [other.nextCursor!, btoa(JSON.stringify({ vs: [1, 'x'] })), 'not-base64!!']) {
      expect((await u.fetch(`/api/cards?cursor=${encodeURIComponent(bad)}`)).status).toBe(400)
    }
  })

  it('moving a row (a new position or unpinning it) moves it in the list', async () => {
    const u = await newUser('order-move')
    const a = await json<Card>(await u.post('/api/cards', { title: 'a', position: 'a' }))
    await u.post('/api/cards', { title: 'b', position: 'b' })
    await u.fetch(`/api/cards/${a.id}`, { method: 'PATCH', json: { position: 'c' } })
    expect((await walk(u, '/api/cards')).map((c) => c.title)).toEqual(['b', 'a'])
    await u.fetch(`/api/cards/${a.id}`, { method: 'PATCH', json: { pinned: true } })
    expect((await walk(u, '/api/cards')).map((c) => c.title)).toEqual(['a', 'b'])
  })
})
