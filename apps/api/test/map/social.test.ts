// Sharing, people, follows and invitations on database v2 (docs/plans/50): the cases of the old rights, shared, follows and invitations
// repo tests, through the real Worker
import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { give, json, make, person, remove, type Page, type Person, type Row } from './helpers'

const rights = (p: Person, objectType: string, objectId: string) => p.fetch(`/api/object-rights?objectType=${objectType}&objectId=${objectId}`)
const apply = (p: Person, body: Record<string, unknown>) => p.post('/api/object-rights/apply', body)
const follow = (p: Person, who: Person) => p.post('/api/follows', { userId: who.userId })
const invite = (p: Person, who: Person, objectType: string, objectId: string, role = 'editor') =>
  p.post('/api/invitations', { type: 'collaboration', recipientId: who.userId, objectType, objectId, payload: { role } })
const answer = (p: Person, id: string, status: 'accepted' | 'declined') => p.fetch(`/api/invitations/${id}`, { method: 'PATCH', json: { status } })

type Collaborator = { id: string | null; role: string; user: { id: string; name: string } }

describe('rights', () => {
  it('apply sets the visibility and takes people away, in one go; it adds nobody', async () => {
    const ann = await person('Ann')
    const bob = await person('Bob')
    const cat = await person('Cat')
    const note = await make(ann, 'notes', { title: 'n' })
    await give(ann, 'notes', note.id, bob, 'reader')
    await give(ann, 'notes', note.id, cat, 'editor')
    const res = await apply(ann, { objectType: 'notes', objectId: note.id, visibility: 'public', remove: [bob.userId], set: [{ userId: bob.userId, role: 'editor' }] })
    expect(res.status).toBe(200)
    const sharing = await json<{ visibility: string; rights: { role: string; user: { id: string } }[] }>(res)
    expect(sharing.visibility).toBe('public')
    expect(sharing.rights.map((r) => [r.user.id, r.role])).toEqual([[cat.userId, 'editor']])
    expect((await json<Row>(await ann.fetch(`/api/notes/${note.id}`))).visibility).toBe('public')
  })

  it("the creator and the collaborators read the list, the creator first; nobody else (a public row's readers neither)", async () => {
    const ann = await person('Ann')
    const bob = await person('Bob')
    const eve = await person('Eve')
    const article = await make(ann, 'articles', { title: 'A', autolinkers: [] })
    await give(ann, 'articles', article.id, bob, 'reader')
    await apply(ann, { objectType: 'articles', objectId: article.id, visibility: 'public' })
    for (const who of [ann, bob]) {
      const list = await json<{ items: Collaborator[] }>(await rights(who, 'articles', article.id))
      expect(list.items.map((r) => [r.user.id, r.role, r.id === null])).toEqual([
        [ann.userId, 'owner', true],
        [bob.userId, 'reader', false],
      ])
    }
    expect((await rights(eve, 'articles', article.id)).status).toBe(404)
    expect((await rights(eve, 'articles', crypto.randomUUID())).status).toBe(404)
  })

  it('only the creator changes a role or the visibility; a collaborator can leave; someone else cannot take one away', async () => {
    const ann = await person()
    const bob = await person()
    const cat = await person()
    const map = await make(ann, 'maps', { title: 'm' })
    await give(ann, 'maps', map.id, bob, 'editor')
    await give(ann, 'maps', map.id, cat, 'reader')
    const list = await json<{ items: Collaborator[] }>(await rights(ann, 'maps', map.id))
    const bobs = list.items.find((r) => r.user.id === bob.userId)!.id!
    const cats = list.items.find((r) => r.user.id === cat.userId)!.id!

    expect((await bob.fetch(`/api/object-rights/${cats}`, { method: 'PATCH', json: { role: 'editor' } })).status).toBe(404)
    expect((await apply(bob, { objectType: 'maps', objectId: map.id, visibility: 'public' })).status).toBe(404)
    expect((await bob.fetch(`/api/object-rights/${cats}`, { method: 'DELETE' })).status).toBe(404)

    const changed = await ann.fetch(`/api/object-rights/${cats}`, { method: 'PATCH', json: { role: 'editor' } })
    expect(await json(changed)).toMatchObject({ id: cats, role: 'editor' })
    expect((await bob.fetch(`/api/object-rights/${bobs}`, { method: 'DELETE' })).status).toBe(204)
    expect((await bob.fetch(`/api/maps/${map.id}`)).status).toBe(404)
  })

  it("editor counts: the caller's own articles that have editors (readers not counted), nobody else's", async () => {
    const ann = await person('Ann')
    const bob = await person('Bob')
    const cat = await person('Cat')
    const article = await make(ann, 'articles', { title: 'a', autolinkers: [] })
    await make(ann, 'articles', { title: 'alone', autolinkers: [] })
    await give(ann, 'articles', article.id, bob, 'editor')
    await give(ann, 'articles', article.id, cat, 'reader')
    const counts = async (p: Person) => (await json<{ items: unknown[] }>(await p.fetch('/api/object-rights/editor-counts'))).items
    expect(await counts(ann)).toEqual([{ id: article.id, editors: 1 }])
    expect(await counts(bob)).toEqual([])
  })

  it("nobody is added directly; a layout, or someone else's row, cannot be changed", async () => {
    const ann = await person()
    const eve = await person()
    const note = await make(ann, 'notes', { title: 'n' })
    expect((await ann.post('/api/object-rights', { objectType: 'notes', objectId: note.id, userId: eve.userId, role: 'reader' })).status).toBe(404)
    expect((await apply(ann, { objectType: 'layouts', objectId: note.id })).status).toBe(400)
    expect((await apply(eve, { objectType: 'notes', objectId: note.id, visibility: 'public' })).status).toBe(404)
  })

  it("takes 50 people away in one Apply (within D1's 100 variables)", async () => {
    const ann = await person()
    const note = await make(ann, 'notes', { title: 'n' })
    const people = Array.from({ length: 50 }, () => crypto.randomUUID())
    const res = await apply(ann, { objectType: 'notes', objectId: note.id, remove: people })
    expect(res.status).toBe(200)
  })
})

describe('shared with me', () => {
  it('lists the rows shared with me, newest first, with title, role and owner, a page at a time; not those in the Trash or gone', async () => {
    const ann = await person('Ann')
    const bob = await person('Bob')
    const a = await make(ann, 'notes', { title: 'first' })
    const b = await make(ann, 'articles', { title: 'second', autolinkers: [] })
    const c = await make(ann, 'maps', { title: 'third' })
    const d = await make(ann, 'projects', { title: 'trashed' })
    const e = await make(ann, 'folders', { title: 'gone' })
    for (const [table, row] of [['notes', a], ['articles', b], ['maps', c], ['projects', d], ['folders', e]] as const) {
      await give(ann, table, row.id, bob, table === 'articles' ? 'editor' : 'reader')
      await new Promise((r) => setTimeout(r, 2)) // a different millisecond each
    }
    await ann.fetch(`/api/projects/${d.id}`, { method: 'PATCH', json: { archived: true } })
    await remove(ann, 'folders', e.id)

    const first = await json<Page>(await bob.fetch('/api/shared?limit=2'))
    expect(first.items.map((i) => [i.objectType, i.title, i.role, (i.owner as { name: string }).name])).toEqual([
      ['maps', 'third', 'reader', 'Ann'],
      ['articles', 'second', 'editor', 'Ann'],
    ])
    const second = await json<Page>(await bob.fetch(`/api/shared?limit=2&cursor=${first.nextCursor}`))
    expect(second.items.map((i) => i.title)).toEqual(['first'])
    expect(second.nextCursor).toBeNull()
    const articles = await json<Page>(await bob.fetch('/api/shared?objectType=articles'))
    expect(articles.items.map((i) => i.objectId)).toEqual([b.id])
    expect((await json<Page>(await ann.fetch('/api/shared'))).items).toEqual([])
  })
})

describe('users lookup', () => {
  it('finds a person by exact email, never shows it; "nobody" and "yourself" answer the same', async () => {
    const ann = await person('Ann')
    const bob = await person('Bob')
    const found = await json(await ann.fetch(`/api/users/lookup?email=${encodeURIComponent(bob.email.toUpperCase())}`))
    expect(found).toEqual({ id: bob.userId, name: 'Bob', image: null })
    const self = await ann.fetch(`/api/users/lookup?email=${encodeURIComponent(ann.email)}`)
    const nobody = await ann.fetch('/api/users/lookup?email=nobody-here@example.com')
    expect([self.status, nobody.status]).toEqual([404, 404])
    expect(await self.json()).toEqual(await nobody.json())
    expect((await ann.fetch('/api/users/lookup?email=not-an-email')).status).toBe(400)
  })
})

describe('follows', () => {
  it('follows once, lists both ways newest first with whether it goes back, and counts', async () => {
    const ann = await person('Ann')
    const bob = await person('Bob')
    const cat = await person('Cat')
    const made = await follow(ann, bob)
    expect(made.status).toBe(201)
    const again = await json<Row>(await follow(ann, bob))
    expect(again.id).toBe((await json<Row>(made)).id)
    await follow(bob, ann)
    await follow(cat, ann)

    const followers = await json<Page>(await ann.fetch('/api/follows?direction=followers'))
    expect(followers.items.map((i) => [(i.user as { name: string }).name, i.mutual])).toEqual([
      ['Cat', false],
      ['Bob', true],
    ])
    const following = await json<Page>(await ann.fetch('/api/follows?direction=following'))
    expect(following.items.map((i) => [(i.user as { name: string }).name, i.mutual])).toEqual([['Bob', true]])
    expect(await json(await ann.fetch('/api/follows/counts'))).toEqual({ followers: 2, following: 1 })
  })

  it('pages through a list', async () => {
    const ann = await person()
    for (let i = 0; i < 3; i++) await follow(await person(`F${i}`), ann)
    const first = await json<Page>(await ann.fetch('/api/follows?direction=followers&limit=2'))
    const second = await json<Page>(await ann.fetch(`/api/follows?direction=followers&limit=2&cursor=${first.nextCursor}`))
    expect([...first.items, ...second.items].map((i) => (i.user as { name: string }).name)).toEqual(['F2', 'F1', 'F0'])
    expect(second.nextCursor).toBeNull()
  })

  it('never oneself, nobody unknown', async () => {
    const ann = await person()
    expect((await ann.post('/api/follows', { userId: ann.userId })).status).toBe(400)
    const unknown = await ann.post('/api/follows', { userId: crypto.randomUUID() })
    expect(unknown.status).toBe(400)
    expect(await unknown.json()).toMatchObject({ code: 'UNKNOWN_REFERENCE' })
  })

  it("someone else's lists: only for the people they collaborate with", async () => {
    const ann = await person()
    const bob = await person()
    const eve = await person()
    expect((await eve.fetch(`/api/follows?direction=followers&userId=${ann.userId}`)).status).toBe(404)
    expect((await eve.fetch(`/api/follows/counts?userId=${ann.userId}`)).status).toBe(404)
    const note = await make(ann, 'notes', { title: 'n' })
    await give(ann, 'notes', note.id, bob, 'reader')
    expect((await bob.fetch(`/api/follows?direction=followers&userId=${ann.userId}`)).status).toBe(200)
    expect((await ann.fetch(`/api/follows/counts?userId=${bob.userId}`)).status).toBe(200)
  })

  it('unfollow, or remove a follower; a third person cannot', async () => {
    const ann = await person()
    const bob = await person()
    const eve = await person()
    const one = await json<Row>(await follow(ann, bob))
    expect((await eve.fetch(`/api/follows/${one.id}`, { method: 'DELETE' })).status).toBe(404)
    expect((await eve.fetch(`/api/follows/${one.id}`)).status).toBe(404)
    expect((await bob.fetch(`/api/follows/${one.id}`)).status).toBe(200)
    expect((await bob.fetch(`/api/follows/${one.id}`, { method: 'DELETE' })).status).toBe(204)
    const two = await json<Row>(await follow(ann, bob))
    expect((await ann.fetch(`/api/follows/${two.id}`, { method: 'DELETE' })).status).toBe(204)
    expect(await json(await ann.fetch('/api/follows/counts'))).toEqual({ followers: 0, following: 0 })
  })
})

describe('invitations: collaboration', () => {
  it('invite someone I follow; they see it, accept, and become a collaborator with its role', async () => {
    const ann = await person('Ann')
    const bob = await person('Bob')
    const article = await make(ann, 'articles', { title: 'Plan', autolinkers: [] })
    await follow(ann, bob)
    const sent = await invite(ann, bob, 'articles', article.id, 'editor')
    expect(sent.status).toBe(201)
    const inv = await json<Row>(sent)
    expect(inv).toMatchObject({ status: 'pending', object: { type: 'articles', id: article.id, title: 'Plan' }, payload: { role: 'editor' } })

    expect(await json(await bob.fetch('/api/invitations/pending-count'))).toEqual({ count: 1 })
    const inbox = await json<Page>(await bob.fetch('/api/invitations?box=inbox&status=pending'))
    expect(inbox.items.map((i) => i.id)).toEqual([inv.id])
    const ofItem = await json<Page>(await ann.fetch(`/api/invitations?box=sent&objectType=articles&objectId=${article.id}`))
    expect(ofItem.items.map((i) => i.id)).toEqual([inv.id])

    const accepted = await answer(bob, inv.id, 'accepted')
    expect(await json(accepted)).toMatchObject({ status: 'accepted' })
    expect((await json<Row>(await bob.fetch(`/api/articles/${article.id}`))).access).toBe('editor')
    expect(await json(await bob.fetch('/api/invitations/pending-count'))).toEqual({ count: 0 })
    // a second Accept writes nothing
    expect((await answer(bob, inv.id, 'accepted')).status).toBe(404)
  })

  it('decline: nothing given; a new invitation can come after', async () => {
    const ann = await person()
    const bob = await person()
    const map = await make(ann, 'maps', { title: 'm' })
    await follow(ann, bob)
    const inv = await json<Row>(await invite(ann, bob, 'maps', map.id, 'reader'))
    expect(await json(await answer(bob, inv.id, 'declined'))).toMatchObject({ status: 'declined' })
    expect((await bob.fetch(`/api/maps/${map.id}`)).status).toBe(404)
    expect((await invite(ann, bob, 'maps', map.id, 'reader')).status).toBe(201)
  })

  it("refuses: someone I don't follow, myself, twice while pending, a collaborator, someone else's item, a note", async () => {
    const ann = await person()
    const bob = await person()
    const cat = await person()
    const project = await make(ann, 'projects', { title: 'p' })
    const theirs = await make(bob, 'folders', { title: 'f' })
    const note = await make(ann, 'notes', { title: 'n' })
    const code = async (res: Response) => [res.status, (await json<{ code: string }>(res)).code]

    expect(await code(await invite(ann, bob, 'projects', project.id))).toEqual([403, 'NOT_FOLLOWING'])
    expect(await code(await invite(ann, ann, 'projects', project.id))).toEqual([400, 'VALIDATION_FAILED'])
    await follow(ann, bob)
    await follow(ann, cat)
    expect((await invite(ann, bob, 'projects', project.id)).status).toBe(201)
    expect(await code(await invite(ann, bob, 'projects', project.id))).toEqual([409, 'ALREADY_INVITED'])
    await give(ann, 'projects', project.id, cat, 'reader')
    expect(await code(await invite(ann, cat, 'projects', project.id))).toEqual([409, 'ALREADY_COLLABORATOR'])
    expect((await invite(ann, bob, 'folders', theirs.id)).status).toBe(404)
    expect((await invite(ann, bob, 'notes', note.id)).status).toBe(400)
  })

  it('unsend: only the sender, only while pending', async () => {
    const ann = await person()
    const bob = await person()
    const folder = await make(ann, 'folders', { title: 'f' })
    await follow(ann, bob)
    const inv = await json<Row>(await invite(ann, bob, 'folders', folder.id))
    expect((await bob.fetch(`/api/invitations/${inv.id}`, { method: 'DELETE' })).status).toBe(404)
    expect((await ann.fetch(`/api/invitations/${inv.id}`, { method: 'DELETE' })).status).toBe(204)
    const again = await json<Row>(await invite(ann, bob, 'folders', folder.id))
    await answer(bob, again.id, 'declined')
    expect((await ann.fetch(`/api/invitations/${again.id}`, { method: 'DELETE' })).status).toBe(404)
  })

  it('unfollowing cancels the pending invitations I sent them (U7); deleting the item removes its invitations', async () => {
    const ann = await person()
    const bob = await person()
    const a = await make(ann, 'articles', { title: 'a', autolinkers: [] })
    const b = await make(ann, 'maps', { title: 'b' })
    const f = await json<Row>(await follow(ann, bob))
    await invite(ann, bob, 'articles', a.id)
    await invite(ann, bob, 'maps', b.id)
    await remove(ann, 'maps', b.id)
    expect(await json(await bob.fetch('/api/invitations/pending-count'))).toEqual({ count: 1 })
    await ann.fetch(`/api/follows/${f.id}`, { method: 'DELETE' })
    expect(await json(await bob.fetch('/api/invitations/pending-count'))).toEqual({ count: 0 })
  })

  it('accepting when the item is in the Trash or gone: 410, nothing given, the invitation removed (U8)', async () => {
    const ann = await person()
    const bob = await person()
    const project = await make(ann, 'projects', { title: 'p' })
    await follow(ann, bob)
    const inv = await json<Row>(await invite(ann, bob, 'projects', project.id))
    await ann.fetch(`/api/projects/${project.id}`, { method: 'PATCH', json: { archived: true } })
    const res = await answer(bob, inv.id, 'accepted')
    expect(res.status).toBe(410)
    expect(await res.json()).toMatchObject({ code: 'NOT_AVAILABLE' })
    expect((await bob.fetch(`/api/invitations/${inv.id}`)).status).toBe(404)
    const right = await env.DB.prepare('SELECT count(*) AS n FROM object_right WHERE row_id = ?').bind(project.id).first<{ n: number }>()
    expect(right?.n).toBe(0)
  })

  it('only the two people see an invitation; only the recipient answers', async () => {
    const ann = await person()
    const bob = await person()
    const eve = await person()
    const map = await make(ann, 'maps', { title: 'm' })
    await follow(ann, bob)
    const inv = await json<Row>(await invite(ann, bob, 'maps', map.id))
    expect((await eve.fetch(`/api/invitations/${inv.id}`)).status).toBe(404)
    expect((await ann.fetch(`/api/invitations/${inv.id}`)).status).toBe(200)
    expect((await answer(ann, inv.id, 'accepted')).status).toBe(404)
    expect((await answer(eve, inv.id, 'accepted')).status).toBe(404)
    expect((await json<Page>(await eve.fetch('/api/invitations?box=inbox'))).items).toEqual([])
  })
})
