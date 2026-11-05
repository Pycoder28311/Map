import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { json, newUser, type PageOf } from './helpers'

type Note = { id: string; title: string; projectId: string | null; project?: unknown; settings?: unknown; tags?: { id: string; name: string }[] }
type Proj = { id: string; name: string; notes?: Note[] }

const count = async (sql: string, ...binds: unknown[]) =>
  Number((await env.DB.prepare(sql).bind(...binds).first<{ n: number }>())!.n)

describe('no connection: same shape, never 404', () => {
  it('belongs-to → null, has-one → null, many-to-many → [], has-many → []', async () => {
    const u = await newUser('nc')
    const n = await json<Note>(await u.post('/api/notes', { title: 'alone' }))
    const p = await json<Proj>(await u.post('/api/projects', { name: 'empty' }))
    expect(await json(await u.fetch(`/api/notes/${n.id}?include=project,settings,tags`))).toMatchObject({ project: null, settings: null, tags: [] })
    expect(await json(await u.fetch(`/api/projects/${p.id}?include=notes`))).toMatchObject({ notes: [] })
    expect((await json<PageOf<Note>>(await u.fetch('/api/notes?include=project,tags'))).items[0]).toMatchObject({ project: null, tags: [] })
  })
})

describe('one-to-many / belongs-to (note.projectId → project)', () => {
  it('links only to your own project; same 400 for missing and not-yours', async () => {
    const alice = await newUser('ra')
    const bob = await newUser('rb')
    const ap = await json<Proj>(await alice.post('/api/projects', { name: 'A' }))
    const notYours = await bob.post('/api/notes', { title: 'x', projectId: ap.id })
    const missing = await bob.post('/api/notes', { title: 'x', projectId: crypto.randomUUID() })
    expect(notYours.status).toBe(400)
    expect(await notYours.json()).toEqual(await missing.json())

    const n = await json<Note>(await alice.post('/api/notes', { title: 'in A', projectId: ap.id }))
    expect(n.projectId).toBe(ap.id)
    const withProject = await json<Note>(await alice.fetch(`/api/notes/${n.id}?include=project`))
    expect(withProject.project).toEqual({ id: ap.id, name: 'A', createdAt: expect.any(String) })

    // bob can't move his note into alice's project either
    const bn = await json<Note>(await bob.post('/api/notes', { title: 'b' }))
    expect((await bob.fetch(`/api/notes/${bn.id}`, { method: 'PATCH', json: { projectId: ap.id } })).status).toBe(400)
    // null removes the link
    expect((await json<Note>(await alice.fetch(`/api/notes/${n.id}`, { method: 'PATCH', json: { projectId: null } }))).projectId).toBeNull()
  })

  it("the children of one parent: /projects/:id/notes, only that project's, only for its owner", async () => {
    const alice = await newUser('ch')
    const bob = await newUser('ch2')
    const p1 = await json<Proj>(await alice.post('/api/projects', { name: 'P1' }))
    const p2 = await json<Proj>(await alice.post('/api/projects', { name: 'P2' }))
    for (let i = 0; i < 4; i++) await alice.post('/api/notes', { title: `p1-${i}`, projectId: p1.id })
    await alice.post('/api/notes', { title: 'p2', projectId: p2.id })

    const page = await json<PageOf<Note>>(await alice.fetch(`/api/projects/${p1.id}/notes?limit=3`))
    expect(page.items).toHaveLength(3)
    expect(page.items.every((n) => n.projectId === p1.id)).toBe(true)
    const rest = await json<PageOf<Note>>(await alice.fetch(`/api/projects/${p1.id}/notes?limit=3&cursor=${page.nextCursor}`))
    expect(rest.items).toHaveLength(1)
    expect((await bob.fetch(`/api/projects/${p1.id}/notes`)).status).toBe(404)
    // same through the filter, and as an include (limited to 3 per project)
    expect((await json<PageOf<Note>>(await alice.fetch(`/api/notes?projectId=${p1.id}&limit=100`))).items).toHaveLength(4)
    const inc = await json<Proj>(await alice.fetch(`/api/projects/${p1.id}?include=notes`))
    expect(inc.notes).toHaveLength(3)
  })

  it('deleting a project clears notes.projectId (set null) and is refused while invoices point to it (restrict)', async () => {
    const u = await newUser('sn')
    const p = await json<Proj>(await u.post('/api/projects', { name: 'gone' }))
    const n = await json<Note>(await u.post('/api/notes', { title: 'stays', projectId: p.id }))
    const inv = await json<{ id: string }>(await u.post('/api/invoices', { projectId: p.id, amount: 10 }))
    const blocked = await u.fetch(`/api/projects/${p.id}`, { method: 'DELETE' })
    expect(blocked.status).toBe(409)
    expect((await json<{ code: string }>(blocked)).code).toBe('HAS_RELATED_ITEMS')
    expect((await u.fetch(`/api/invoices/${inv.id}`, { method: 'DELETE' })).status).toBe(204)
    expect((await u.fetch(`/api/projects/${p.id}`, { method: 'DELETE' })).status).toBe(204)
    expect((await json<Note>(await u.fetch(`/api/notes/${n.id}`))).projectId).toBeNull()
  })
})

describe('many-to-many (note ↔ tag through note_tag)', () => {
  it('links own tags; diffs on update; missing field keeps, [] clears; max 5; not-yours refused', async () => {
    const alice = await newUser('mm')
    const bob = await newUser('mm2')
    const t = []
    for (const name of ['a', 'b', 'c', 'd', 'e', 'f']) t.push((await json<{ id: string }>(await alice.post('/api/tags', { name }))).id)
    const bobTag = (await json<{ id: string }>(await bob.post('/api/tags', { name: 'bob' }))).id

    const n = await json<Note>(await alice.post('/api/notes', { title: 'tagged', tagIds: [t[0], t[1], t[0]] }))
    const tags = async () => ((await json<Note>(await alice.fetch(`/api/notes/${n.id}?include=tags`))).tags ?? []).map((x) => x.id).sort()
    expect(await tags()).toEqual([t[0], t[1]].sort()) // duplicates removed

    await alice.fetch(`/api/notes/${n.id}`, { method: 'PATCH', json: { tagIds: [t[1], t[2]] } })
    expect(await tags()).toEqual([t[1], t[2]].sort())
    await alice.fetch(`/api/notes/${n.id}`, { method: 'PATCH', json: { title: 'renamed' } })
    expect(await tags()).toEqual([t[1], t[2]].sort()) // field missing → unchanged
    expect((await alice.fetch(`/api/notes/${n.id}`, { method: 'PATCH', json: { tagIds: t } })).status).toBe(400) // 6 > max 5
    expect((await alice.fetch(`/api/notes/${n.id}`, { method: 'PATCH', json: { tagIds: [bobTag] } })).status).toBe(400)
    expect(await tags()).toEqual([t[1], t[2]].sort()) // refused writes changed nothing
    await alice.fetch(`/api/notes/${n.id}`, { method: 'PATCH', json: { tagIds: [] } })
    expect(await tags()).toEqual([])

    // bob can't attach tags to alice's note
    expect((await bob.fetch(`/api/notes/${n.id}`, { method: 'PATCH', json: { tagIds: [bobTag] } })).status).toBe(404)
    expect(await count('SELECT COUNT(*) AS n FROM note_tag WHERE note_id = ?', n.id)).toBe(0)
  })

  it("a refused create saves nothing (the row and its links are one batch)", async () => {
    const u = await newUser('mm3')
    const before = await count('SELECT COUNT(*) AS n FROM note WHERE user_id = ?', u.userId)
    expect((await u.post('/api/notes', { title: 'x', tagIds: [crypto.randomUUID()] })).status).toBe(400)
    expect(await count('SELECT COUNT(*) AS n FROM note WHERE user_id = ?', u.userId)).toBe(before)
  })
})

describe('one-to-one (note_settings.noteId unique)', () => {
  it('include as an object; a second settings row for the same note → 409; only for your own note', async () => {
    const alice = await newUser('oo')
    const bob = await newUser('oo2')
    const n = await json<Note>(await alice.post('/api/notes', { title: 'n' }))
    expect((await alice.post('/api/settings', { noteId: n.id, color: 'red' })).status).toBe(201)
    expect((await alice.post('/api/settings', { noteId: n.id, color: 'blue' })).status).toBe(409)
    expect((await bob.post('/api/settings', { noteId: n.id })).status).toBe(400)
    expect((await json<Note>(await alice.fetch(`/api/notes/${n.id}?include=settings`))).settings).toMatchObject({ noteId: n.id, color: 'red' })
  })
})

describe('cascade deletion', () => {
  it('deleting a note removes its links and settings; deleting the account removes all its rows', async () => {
    const u = await newUser('cas')
    const tag = (await json<{ id: string }>(await u.post('/api/tags', { name: 't' }))).id
    const p = await json<Proj>(await u.post('/api/projects', { name: 'p' }))
    const n = await json<Note>(await u.post('/api/notes', { title: 'n', tagIds: [tag], projectId: p.id }))
    await u.post('/api/settings', { noteId: n.id })
    expect((await u.fetch(`/api/notes/${n.id}`, { method: 'DELETE' })).status).toBe(204)
    expect(await count('SELECT COUNT(*) AS n FROM note_tag WHERE note_id = ?', n.id)).toBe(0)
    expect(await count('SELECT COUNT(*) AS n FROM note_settings WHERE note_id = ?', n.id)).toBe(0)
    expect(await count('SELECT COUNT(*) AS n FROM tag WHERE id = ?', tag)).toBe(1) // the tag itself stays

    await u.post('/api/notes', { title: 'n2', tagIds: [tag] })
    expect((await u.post('/api/auth/delete-user', { password: 'Xq7#vLm2pR9!tZ' })).status).toBe(200)
    for (const t of ['note', 'tag', 'project', 'note_settings']) {
      expect(await count(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`, u.userId), t).toBe(0)
    }
  })
})
