import { describe, expect, it } from 'vitest'
import { anonymous, json, newAdmin, newUser, type PageOf } from './helpers'

type Note = { id: string; title: string }

describe('owner tables: each user sees and changes only their own rows', () => {
  it("another user's row is invisible: 404 on get, update and delete; absent from lists", async () => {
    const alice = await newUser('alice')
    const bob = await newUser('bob')
    const note = await json<Note>(await alice.post('/api/notes', { title: 'private' }))

    expect((await bob.fetch(`/api/notes/${note.id}`)).status).toBe(404)
    expect((await bob.fetch(`/api/notes/${note.id}`, { method: 'PATCH', json: { title: 'hacked' } })).status).toBe(404)
    expect((await bob.fetch(`/api/notes/${note.id}`, { method: 'DELETE' })).status).toBe(404)
    const bobs = await json<PageOf<Note>>(await bob.fetch('/api/notes'))
    expect(bobs.items.map((n) => n.id)).not.toContain(note.id)

    const still = await json<Note>(await alice.fetch(`/api/notes/${note.id}`))
    expect(still.title).toBe('private')
  })

  it('a missing id and someone else\'s id give the same 404 (no way to test which ids exist)', async () => {
    const alice = await newUser('a2')
    const bob = await newUser('b2')
    const note = await json<Note>(await alice.post('/api/notes', { title: 'x' }))
    const other = await bob.fetch(`/api/notes/${note.id}`)
    const missing = await bob.fetch(`/api/notes/${crypto.randomUUID()}`)
    expect(other.status).toBe(missing.status)
    expect(await other.json()).toEqual(await missing.json())
  })

  it('signed out → 401 for every operation', async () => {
    const anon = anonymous()
    expect((await anon.fetch('/api/notes')).status).toBe(401)
    expect((await anon.fetch('/api/notes/abc')).status).toBe(401)
    expect((await anon.post('/api/notes', { title: 'x' })).status).toBe(401)
    expect((await anon.fetch('/api/notes/abc', { method: 'PATCH', json: { title: 'x' } })).status).toBe(401)
    expect((await anon.fetch('/api/notes/abc', { method: 'DELETE' })).status).toBe(401)
  })

  it('admins get no special access to private owner tables', async () => {
    const alice = await newUser('a3')
    const admin = await newAdmin()
    const note = await json<Note>(await alice.post('/api/notes', { title: 'mine' }))
    expect((await admin.fetch(`/api/notes/${note.id}`)).status).toBe(404)
  })
})

describe('public-owner: everyone reads; owners change their own; admins moderate', () => {
  it('works for anonymous, owner, other user and admin', async () => {
    const alice = await newUser('pa')
    const bob = await newUser('pb')
    const admin = await newAdmin()
    const post = await json<Note>(await alice.post('/api/posts', { title: 'hello' }))

    expect((await anonymous().fetch(`/api/posts/${post.id}`)).status).toBe(200)
    expect((await anonymous().post('/api/posts', { title: 'x' })).status).toBe(401)
    expect((await bob.fetch(`/api/posts/${post.id}`, { method: 'PATCH', json: { title: 'hacked' } })).status).toBe(404)
    expect((await bob.fetch(`/api/posts/${post.id}`, { method: 'DELETE' })).status).toBe(404)
    expect((await alice.fetch(`/api/posts/${post.id}`, { method: 'PATCH', json: { title: 'edited' } })).status).toBe(200)
    expect((await admin.fetch(`/api/posts/${post.id}`, { method: 'DELETE' })).status).toBe(204)
  })
})

describe('public-read: everyone reads, only admins write', () => {
  it('users get 403, admins can write, anyone can read', async () => {
    const user = await newUser('cr')
    const admin = await newAdmin()
    expect((await user.post('/api/categories', { name: 'nope' })).status).toBe(403)
    const cat = await json<Note>(await admin.post('/api/categories', { name: `Cat ${crypto.randomUUID().slice(0, 4)}` }))
    expect((await anonymous().fetch(`/api/categories/${cat.id}`)).status).toBe(200)
    expect((await user.fetch(`/api/categories/${cat.id}`, { method: 'DELETE' })).status).toBe(403)
  })
})

describe('admin tables', () => {
  it('anonymous 401, users 403, admins allowed', async () => {
    const user = await newUser('au')
    const admin = await newAdmin()
    expect((await anonymous().fetch('/api/audit')).status).toBe(401)
    expect((await user.fetch('/api/audit')).status).toBe(403)
    expect((await user.post('/api/audit', { message: 'x' })).status).toBe(403)
    expect((await admin.post('/api/audit', { message: 'ok' })).status).toBe(201)
    expect((await admin.fetch('/api/audit')).status).toBe(200)
  })
})

describe('the session decides who you are, nothing else', () => {
  it('a forged userId in the body or the address is refused or ignored', async () => {
    const alice = await newUser('fa')
    const bob = await newUser('fb')
    expect((await bob.post('/api/notes', { title: 'x', userId: alice.userId })).status).toBe(400) // strict schema
    const n = await json<Note & { userId?: string }>(await bob.post('/api/notes', { title: 'mine' }))
    expect(n.userId).toBeUndefined() // the owner column is never returned
    expect((await bob.fetch(`/api/notes?userId=${alice.userId}`)).status).toBe(400) // the owner can't be a filter
  })

  it('cross-site writes are blocked by the global CSRF check', async () => {
    const alice = await newUser('csrf')
    expect((await alice.post('/api/notes', { title: 'x' }, { origin: 'https://evil.example' })).status).toBe(403)
  })
})
