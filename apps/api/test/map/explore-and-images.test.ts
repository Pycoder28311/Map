// Explore (docs/plans/41, 50) and images in rich text (docs/plans/50 §1.3), through the real Worker
import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { json, make, person, type Page, type Person, type Row } from './helpers'

const explore = async (p: Person, query = '') => json<Page>(await p.fetch(`/api/explore${query}`))
const publish = (p: Person, table: string, id: string) => p.post('/api/object-rights/apply', { objectType: table, objectId: id, visibility: 'public' })
/** A unique word, so one test's rows are found among the others' */
const tag = () => `t${crypto.randomUUID().slice(0, 8)}`

describe('explore', () => {
  it('lists public objects of every explorable table, newest first, with their owner; never private ones, notes or the Trash', async () => {
    const ann = await person('Ann')
    const bob = await person('Bob')
    const t = tag()
    const rows: [string, Row][] = []
    for (const table of ['projects', 'folders', 'articles', 'maps', 'notes'] as const) {
      const row = await make(ann, table, { title: `${t} ${table}`, ...(table === 'articles' ? { autolinkers: [] } : {}) })
      await publish(ann, table, row.id)
      rows.push([table, row])
      await new Promise((r) => setTimeout(r, 2))
    }
    await make(ann, 'maps', { title: `${t} private` })
    const trashed = await make(ann, 'projects', { title: `${t} trashed` })
    await publish(ann, 'projects', trashed.id)
    await ann.fetch(`/api/projects/${trashed.id}`, { method: 'PATCH', json: { archived: true } })

    const page = await explore(bob, `?q=${t}`)
    expect(page.items.map((i) => i.type)).toEqual(['maps', 'articles', 'folders', 'projects'])
    expect(page.items[0]).toMatchObject({ owner: { id: ann.userId, name: 'Ann' }, mine: false, id: rows[3]![1].id })
    expect((await explore(ann, `?q=${t}`)).items.every((i) => i.mine)).toBe(true)
  })

  it('searches titles, and the first words of articles and projects; case does not matter; % and _ are themselves', async () => {
    const ann = await person()
    const t = tag()
    const a = await make(ann, 'articles', { title: 'Plain', content: `<p>about ${t} LIGHT</p>`, autolinkers: [] })
    const m = await make(ann, 'maps', { title: `${t} 100%_done` })
    for (const [table, row] of [['articles', a], ['maps', m]] as const) await publish(ann, table, row.id)
    expect((await explore(ann, `?q=${t}%20light`)).items.map((i) => i.id)).toEqual([a.id])
    expect((await explore(ann, `?q=${encodeURIComponent(`${t} 100%_`)}`)).items.map((i) => i.id)).toEqual([m.id])
    expect((await explore(ann, `?q=${encodeURIComponent(`${t} 1_0%`)}`)).items).toEqual([])
  })

  it('one type only; pages across the tables with no repeats and no gaps (rows of the same millisecond too)', async () => {
    const ann = await person()
    const t = tag()
    const made: string[] = []
    for (const table of ['projects', 'folders', 'maps', 'projects', 'maps'] as const) {
      const row = await make(ann, table, { title: `${t} ${table}` })
      await publish(ann, table, row.id)
      made.push(row.id)
    }
    // the same date for all: the order falls back to the table, then the id
    await env.DB.batch(['projects', 'folders', 'maps'].map((table) => env.DB.prepare(`UPDATE ${table} SET created_at = 1700000000000 WHERE title LIKE ?`).bind(`${t}%`)))
    expect((await explore(ann, `?q=${t}&type=maps`)).items.map((i) => i.type)).toEqual(['maps', 'maps'])
    const seen: string[] = []
    let cursor: string | null = null
    do {
      const page: Page = await explore(ann, `?q=${t}&limit=2${cursor ? `&cursor=${cursor}` : ''}`)
      seen.push(...page.items.map((i) => i.id))
      cursor = page.nextCursor
    } while (cursor)
    expect(seen.sort()).toEqual([...made].sort())
  })

  it('a made-up cursor is a 400; it is list only', async () => {
    const ann = await person()
    expect((await ann.fetch('/api/explore?cursor=nonsense')).status).toBe(400)
    expect((await ann.post('/api/explore', {})).status).toBe(404)
    expect((await ann.fetch('/api/explore?type=notes')).status).toBe(400)
  })
})

describe('images in rich text', () => {
  it('keeps an image uploaded to this site and drops one from another domain', async () => {
    const ann = await person()
    const form = new FormData()
    form.append('file', new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])], 'x.png', { type: 'image/png' }))
    const uploaded = await json<{ url: string }>(await ann.fetch('/api/files', { method: 'POST', body: form }))
    const content = `<p>a</p><img src="${uploaded.url}"><img src="https://evil.test/${crypto.randomUUID()}.png">`
    const note = await make(ann, 'notes', { title: 'n', content })
    const stored = (await json<Row>(await ann.fetch(`/api/notes/${note.id}`))).content as string
    expect(stored).toContain(uploaded.url)
    expect(stored).not.toContain('evil.test')
  })

  it('a PDF is refused: Map takes images only', async () => {
    const ann = await person()
    const form = new FormData()
    form.append('file', new File([new TextEncoder().encode('%PDF-1.7\n')], 'paper.pdf'))
    expect((await ann.fetch('/api/files', { method: 'POST', body: form })).status).toBe(415)
  })
})
