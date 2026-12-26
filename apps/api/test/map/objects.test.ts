// Map's object tables as BackendFormat resources (docs/plans/49 §4): the cases of the old ownedRepo.suite.ts, through the real Worker
import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { give, json, list, make, patch, person, remove, type Row } from './helpers'

describe('owners and other people', () => {
  it("someone else's row is 404 (read, change, delete), exactly like a missing one", async () => {
    const ann = await person()
    const bob = await person()
    const note = await make(ann, 'notes', { title: 'mine' })
    for (const res of [
      await bob.fetch(`/api/notes/${note.id}`),
      await patch(bob, 'notes', note.id, { title: 'x' }),
      await remove(bob, 'notes', note.id),
      await bob.fetch(`/api/notes/${crypto.randomUUID()}`),
    ]) {
      expect(res.status).toBe(404)
    }
    expect((await list(bob, 'notes')).items).toEqual([])
    expect((await json<Row>(await ann.fetch(`/api/notes/${note.id}`))).title).toBe('mine')
  })

  it("a reader can't save; an editor saves the content but never the owner's fields", async () => {
    const ann = await person()
    const reader = await person()
    const editor = await person()
    const article = await make(ann, 'articles', { title: 'A', autolinkers: [] })
    await give(ann, 'articles', article.id, reader, 'reader')
    await give(ann, 'articles', article.id, editor, 'editor')

    const read = await json<Row>(await reader.fetch(`/api/articles/${article.id}`))
    expect(read.access).toBe('reader')
    // a reader's copy has no editor fields, a non-owner's none of the owner's
    expect(read).not.toHaveProperty('autolinkers')
    expect(read).not.toHaveProperty('pinned')
    expect(read).not.toHaveProperty('visibility')
    expect((await patch(reader, 'articles', article.id, { title: 'B', baseVersion: 0 })).status).toBe(403)

    const edited = await patch(editor, 'articles', article.id, { title: 'B', baseVersion: 0 })
    expect(edited.status).toBe(200)
    const saved = await json(edited)
    expect(saved).toMatchObject({ title: 'B', version: 1, access: 'editor', editedByMe: true })
    expect(saved).toHaveProperty('autolinkers')
    for (const body of [{ pinned: true }, { archived: true }, { visibility: 'public' }, { projectId: null }]) {
      expect((await patch(editor, 'articles', article.id, body)).status).toBe(403)
    }
    // lists, deleting and making stay the owner's
    expect((await remove(editor, 'articles', article.id)).status).toBe(404)
    expect((await list(editor, 'articles')).items).toEqual([])
  })

  it('a save over an older version is 409, with the version and who saved it', async () => {
    const ann = await person('Ann')
    const ed = await person('Ed')
    const note = await make(ann, 'notes', { title: 'one' })
    await give(ann, 'notes', note.id, ed, 'editor')
    expect((await patch(ed, 'notes', note.id, { content: '<p>two</p>', baseVersion: 0 })).status).toBe(200)
    const stale = await patch(ann, 'notes', note.id, { content: '<p>three</p>', baseVersion: 0 })
    expect(stale.status).toBe(409)
    expect(await json(stale)).toMatchObject({
      code: 'CONFLICT',
      details: [
        { path: 'version', message: '1' },
        { path: 'editedBy', message: 'Ed' },
      ],
    })
    const now = await json<Row>(await ann.fetch(`/api/notes/${note.id}`))
    expect(now).toMatchObject({ content: '<p>two</p>', version: 1, editedByMe: false })
    expect(now).not.toHaveProperty('editedBy')
  })

  it('a public row is read by anyone signed in, not while it is in the Trash; a note is never public', async () => {
    const ann = await person()
    const bob = await person()
    const project = await make(ann, 'projects', { title: 'P' })
    expect((await bob.fetch(`/api/projects/${project.id}`)).status).toBe(404)
    expect((await patch(ann, 'projects', project.id, { visibility: 'public' })).status).toBe(200)
    expect(await json(await bob.fetch(`/api/projects/${project.id}`))).toMatchObject({ title: 'P', access: 'reader' })
    await patch(ann, 'projects', project.id, { archived: true })
    expect((await bob.fetch(`/api/projects/${project.id}`)).status).toBe(404)
    const note = await make(ann, 'notes', { title: 'N' })
    expect((await patch(ann, 'notes', note.id, { visibility: 'public' })).status).toBe(200)
  })
})

describe('order, previews and the Trash', () => {
  it('a new row goes first, before the rows of every object table (same pin)', async () => {
    const ann = await person()
    const a = await make(ann, 'notes', { title: 'a' })
    const b = await make(ann, 'notes', { title: 'b' })
    expect((await list(ann, 'notes')).items.map((r) => r.title)).toEqual(['b', 'a'])
    const project = await make(ann, 'projects', { title: 'p' })
    expect(String(project.position) < String(b.position)).toBe(true)
    // pinned rows first; a new pinned row goes first among them
    const pinned = await make(ann, 'notes', { title: 'pinned', pinned: true })
    expect((await list(ann, 'notes')).items.map((r) => r.title)).toEqual(['pinned', 'b', 'a'])
    expect(pinned.position).toBeTruthy()
    // a position sent by the app is kept (dragging a row)
    const placed = await make(ann, 'notes', { title: 'last', position: 'a5' })
    expect(placed.position).toBe('a5')
    expect(a.position).not.toBe(b.position)
  })

  it('the preview follows the text; lists send the preview, not the text', async () => {
    const ann = await person()
    const note = await make(ann, 'notes', { title: 't', content: '<p>Hello <b>world</b></p>' })
    expect(note.preview).toBe('Hello world')
    const [item] = (await list(ann, 'notes')).items
    expect(item).toMatchObject({ id: note.id, preview: 'Hello world' })
    expect(item).not.toHaveProperty('content')
    expect(await json(await patch(ann, 'notes', note.id, { content: '<p>Bye</p>' }))).toMatchObject({ preview: 'Bye' })
    // a title change leaves it as it is; nobody sends it
    expect(await json(await patch(ann, 'notes', note.id, { title: 'u' }))).toMatchObject({ preview: 'Bye' })
    expect((await patch(ann, 'notes', note.id, { preview: 'mine' })).status).toBe(400)
    // an article's list rows leave out its autolinkers too
    await make(ann, 'articles', { title: 'A', content: '<p>x</p>', autolinkers: [] })
    const [article] = (await list(ann, 'articles')).items
    expect(article).not.toHaveProperty('content')
    expect(article).not.toHaveProperty('autolinkers')
    expect(article).toHaveProperty('infobox')
  })

  it('the Trash: archived rows only in ?archived=true', async () => {
    const ann = await person()
    const kept = await make(ann, 'folders', { title: 'kept' })
    const trashed = await make(ann, 'folders', { title: 'trashed' })
    await patch(ann, 'folders', trashed.id, { archived: true })
    expect((await list(ann, 'folders')).items.map((r) => r.id)).toEqual([kept.id])
    expect((await list(ann, 'folders', '?archived=true')).items.map((r) => r.id)).toEqual([trashed.id])
  })

  it('a new row needs its title (or text); unknown fields and lists are refused', async () => {
    const ann = await person()
    expect((await ann.post('/api/notes', {})).status).toBe(400)
    expect((await ann.post('/api/maps', { title: '' })).status).toBe(400)
    expect((await ann.post('/api/notes', { title: 'x', userId: ann.userId })).status).toBe(400)
    expect((await ann.post('/api/maps', { title: 'x', fileKey: 'boards/x.bin' })).status).toBe(400)
    expect((await ann.fetch('/api/notes?objectType=project')).status).toBe(400)
  })
})

describe('parents', () => {
  it("a parent is one of the caller's own projects or folders; setting one clears the other", async () => {
    const ann = await person()
    const bob = await person()
    const project = await make(ann, 'projects', { title: 'P' })
    const folder = await make(ann, 'folders', { title: 'F' })
    const theirs = await make(bob, 'projects', { title: 'theirs' })
    expect((await ann.post('/api/notes', { title: 'n', projectId: theirs.id })).status).toBe(400)
    expect((await ann.post('/api/notes', { title: 'n', projectId: project.id, folderId: folder.id })).status).toBe(400)
    const note = await make(ann, 'notes', { title: 'n', projectId: project.id })
    expect((await list(ann, 'notes', `?projectId=${project.id}`)).items.map((r) => r.id)).toEqual([note.id])
    expect(await json(await patch(ann, 'notes', note.id, { folderId: folder.id }))).toMatchObject({ projectId: null, folderId: folder.id })
    expect((await list(ann, 'notes', `?projectId=${project.id}`)).items).toEqual([])
    expect((await list(ann, 'notes', `?folderId=${folder.id}`)).items.map((r) => r.id)).toEqual([note.id])
  })

  it('a map goes into a project or a folder, and stays when that is deleted', async () => {
    const ann = await person()
    const bob = await person()
    const project = await make(ann, 'projects', { title: 'P' })
    const folder = await make(ann, 'folders', { title: 'F' })
    const theirs = await make(bob, 'projects', { title: 'theirs' })
    expect((await ann.post('/api/maps', { title: 'm', projectId: theirs.id })).status).toBe(400)
    expect((await ann.post('/api/maps', { title: 'm', projectId: project.id, folderId: folder.id })).status).toBe(400)
    const map = await make(ann, 'maps', { title: 'm', projectId: project.id })
    expect((await list(ann, 'maps', `?projectId=${project.id}`)).items.map((r) => r.id)).toEqual([map.id])
    expect(await json(await patch(ann, 'maps', map.id, { folderId: folder.id }))).toMatchObject({ projectId: null, folderId: folder.id })
    await patch(ann, 'maps', map.id, { projectId: project.id })
    expect((await remove(ann, 'projects', project.id)).status).toBe(204)
    expect(await json(await ann.fetch(`/api/maps/${map.id}`))).toMatchObject({ projectId: null, folderId: null })
  })

  it("a deleted folder's children become orphans (not lost)", async () => {
    const ann = await person()
    const folder = await make(ann, 'folders', { title: 'F' })
    const note = await make(ann, 'notes', { title: 'n', folderId: folder.id })
    const sub = await make(ann, 'folders', { title: 'sub', folderId: folder.id })
    expect((await remove(ann, 'folders', folder.id)).status).toBe(204)
    expect(await json(await ann.fetch(`/api/notes/${note.id}`))).toMatchObject({ folderId: null })
    expect(await json(await ann.fetch(`/api/folders/${sub.id}`))).toMatchObject({ folderId: null })
  })

  it("a folder can't go into itself or its own subfolders", async () => {
    const ann = await person()
    const a = await make(ann, 'folders', { title: 'a' })
    const b = await make(ann, 'folders', { title: 'b', folderId: a.id })
    const c = await make(ann, 'folders', { title: 'c', folderId: b.id })
    expect((await patch(ann, 'folders', a.id, { folderId: a.id })).status).toBe(400)
    expect((await patch(ann, 'folders', a.id, { folderId: c.id })).status).toBe(400)
    expect((await patch(ann, 'folders', c.id, { folderId: a.id })).status).toBe(200)
  })
})

describe('what a note is about', () => {
  it("one of the caller's maps, or an article they may read", async () => {
    const ann = await person()
    const bob = await person()
    const map = await make(ann, 'maps', { title: 'M' })
    const theirMap = await make(bob, 'maps', { title: 'theirs' })
    const privateArticle = await make(bob, 'articles', { title: 'private', autolinkers: [] })
    const publicArticle = await make(bob, 'articles', { title: 'public', autolinkers: [] })
    await patch(bob, 'articles', publicArticle.id, { visibility: 'public' })
    const about = (attachedMapId: string | null, attachedArticleId: string | null, attachedNode: number | null = null) => ({
      title: 'n',
      attachedMapId,
      attachedArticleId,
      attachedNode,
    })
    expect((await ann.post('/api/notes', about(map.id, null, 7))).status).toBe(201)
    expect((await ann.post('/api/notes', about(theirMap.id, null))).status).toBe(400)
    expect((await ann.post('/api/notes', about(null, privateArticle.id))).status).toBe(400)
    expect((await ann.post('/api/notes', about(null, publicArticle.id))).status).toBe(201)
    // the three go together; one thing at most; a node only in a map
    expect((await ann.post('/api/notes', { title: 'n', attachedMapId: map.id })).status).toBe(400)
    expect((await ann.post('/api/notes', about(map.id, publicArticle.id))).status).toBe(400)
    expect((await ann.post('/api/notes', about(null, publicArticle.id, 3))).status).toBe(400)
  })
})

describe('deleting a shared row', () => {
  it('its rights and invitations go in the same batch', async () => {
    const ann = await person()
    const bob = await person()
    const project = await make(ann, 'projects', { title: 'P' })
    await give(ann, 'projects', project.id, bob, 'reader')
    await env.DB.prepare('INSERT INTO invitations (id, type, sender_id, recipient_id, object_type, object_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(crypto.randomUUID(), 'collaboration', ann.userId, bob.userId, 'projects', project.id, Date.now())
      .run()
    const count = async (sql: string) => (await env.DB.prepare(sql).bind(project.id).first<{ n: number }>())!.n
    expect((await remove(bob, 'projects', project.id)).status).toBe(404)
    expect(await count('SELECT count(*) AS n FROM object_right WHERE row_id = ?')).toBe(1)
    expect(await count('SELECT count(*) AS n FROM invitations WHERE object_id = ?')).toBe(1)
    expect((await remove(ann, 'projects', project.id)).status).toBe(204)
    expect(await count('SELECT count(*) AS n FROM object_right WHERE row_id = ?')).toBe(0)
    expect(await count('SELECT count(*) AS n FROM invitations WHERE object_id = ?')).toBe(0)
  })
})

describe('layouts', () => {
  it("the owner's only, newest first, no route for one by id", async () => {
    const ann = await person()
    const bob = await person()
    const first = await make(ann, 'layouts', { panelA: 'dashboard' })
    const second = await make(ann, 'layouts', { panelA: `note:${crypto.randomUUID()}`, template: '2-cols' })
    expect((await list(ann, 'layouts')).items.map((r) => r.id)).toEqual([second.id, first.id])
    expect((await list(bob, 'layouts')).items).toEqual([])
    expect((await ann.fetch(`/api/layouts/${first.id}`)).status).toBe(404)
    expect((await ann.post('/api/layouts', { panelA: '' })).status).toBe(400)
    expect((await patch(bob, 'layouts', first.id, { panelB: 'notes' })).status).toBe(404)
    expect(await json(await patch(ann, 'layouts', first.id, { archived: true }))).toMatchObject({ archived: true })
  })
})
