// Sharing (access 'shared', docs/crud.md): readers open a row, editors change its content, everything else stays the
// owner's; no access answers exactly like a missing row (404). Example table: page + example_right (test/fixtures/schema.ts)
import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { accessOf, defineResource } from '../../src/lib/crud'
import { pages } from '../fixtures/resources'
import { anonymous, json, newUser, type PageOf } from './helpers'

type Page = Record<string, unknown> & { id: string; title: string; access: string; version: number }
type User = Awaited<ReturnType<typeof newUser>>

/** A right, written straight into the test database (a site's own route does this, e.g. after an invitation) */
async function grant(owner: User, pageId: string, to: User, role: 'reader' | 'editor') {
  await env.DB.prepare('INSERT INTO example_right (id, resource, row_id, user_id, role, granted_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), 'pages', pageId, to.userId, role, owner.userId, Date.now())
    .run()
}
const patch = (u: User, id: string, body: Record<string, unknown>) => u.fetch(`/api/pages/${id}`, { method: 'PATCH', json: body })
const get = (u: User | ReturnType<typeof anonymous>, id: string) => u.fetch(`/api/pages/${id}`)

async function setup() {
  const owner = await newUser('owner')
  const page = await json<Page>(await owner.post('/api/pages', { title: 'plan', body: 'text', draftNotes: 'editors only' }))
  await patch(owner, page.id, { pinned: true })
  return { owner, page }
}

describe('sharing', () => {
  it('the owner sees everything, with access "owner"', async () => {
    const { owner, page } = await setup()
    expect(await json<Page>(await get(owner, page.id))).toMatchObject({ access: 'owner', pinned: true, visibility: 'private', draftNotes: 'editors only' })
    const list = await json<PageOf<Page>>(await owner.fetch('/api/pages'))
    expect(list.items.map((p) => [p.id, p.access])).toEqual([[page.id, 'owner']])
  })

  it('without a right: 404, exactly like a missing row', async () => {
    const { page } = await setup()
    const stranger = await newUser('stranger')
    for (const res of [await get(stranger, page.id), await patch(stranger, page.id, { title: 'x' }), await stranger.fetch(`/api/pages/${page.id}`, { method: 'DELETE' })]) {
      expect(res.status).toBe(404)
      expect(await json(res)).toMatchObject({ code: 'NOT_FOUND' })
    }
    expect((await get(anonymous(), page.id)).status).toBe(401)
  })

  it("a reader opens it without the owner's or the editors' fields, and can't change it", async () => {
    const { owner, page } = await setup()
    const reader = await newUser('reader')
    await grant(owner, page.id, reader, 'reader')
    const seen = await json<Page>(await get(reader, page.id))
    expect(seen).toMatchObject({ access: 'reader', title: 'plan', body: 'text' })
    for (const hidden of ['pinned', 'visibility', 'archived', 'draftNotes']) expect(seen).not.toHaveProperty(hidden)
    const refused = await patch(reader, page.id, { title: 'mine now' })
    expect(refused.status).toBe(403)
    expect((await json<Page>(await get(owner, page.id))).title).toBe('plan')
    // never in the reader's own list, never deletable
    expect((await json<PageOf<Page>>(await reader.fetch('/api/pages'))).items).toEqual([])
    expect((await reader.fetch(`/api/pages/${page.id}`, { method: 'DELETE' })).status).toBe(404)
  })

  it("an editor changes the content (a new version, theirs), never the owner's fields", async () => {
    const { owner, page } = await setup()
    const editor = await newUser('editor')
    await grant(owner, page.id, editor, 'editor')
    const seen = await json<Page>(await get(editor, page.id))
    expect(seen).toMatchObject({ access: 'editor', draftNotes: 'editors only' })
    expect(seen).not.toHaveProperty('pinned')

    const saved = await patch(editor, page.id, { body: 'better', baseVersion: seen.version })
    expect(saved.status).toBe(200)
    expect(await json<Page>(saved)).toMatchObject({ access: 'editor', body: 'better', version: seen.version + 1 })

    for (const field of [{ pinned: false }, { visibility: 'public' }, { archived: true }]) {
      const res = await patch(editor, page.id, field)
      expect(res.status, JSON.stringify(field)).toBe(403)
    }
    expect(await json<Page>(await get(owner, page.id))).toMatchObject({ pinned: true, visibility: 'private', archived: false, body: 'better' })
    expect((await editor.fetch(`/api/pages/${page.id}`, { method: 'DELETE' })).status).toBe(404)
  })

  it('public rows are readable by anyone signed in', async () => {
    const { owner, page } = await setup()
    const anyone = await newUser('anyone')
    expect((await get(anyone, page.id)).status).toBe(404)
    await patch(owner, page.id, { visibility: 'public' })
    expect(await json<Page>(await get(anyone, page.id))).toMatchObject({ access: 'reader', title: 'plan' })
    expect((await patch(anyone, page.id, { title: 'x' })).status).toBe(403)
    expect((await get(anonymous(), page.id)).status).toBe(401)
  })

  it('a row in the Trash is its owner\'s only', async () => {
    const { owner, page } = await setup()
    const editor = await newUser('editor-trash')
    await grant(owner, page.id, editor, 'editor')
    await patch(owner, page.id, { archived: true, visibility: 'public' })
    expect((await get(editor, page.id)).status).toBe(404)
    expect((await patch(editor, page.id, { title: 'x' })).status).toBe(404)
    expect((await get(owner, page.id)).status).toBe(200)
  })

  it('a right removed is respected at once', async () => {
    const { owner, page } = await setup()
    const editor = await newUser('editor-removed')
    await grant(owner, page.id, editor, 'editor')
    expect((await patch(editor, page.id, { title: 'ok' })).status).toBe(200)
    await env.DB.prepare('DELETE FROM example_right WHERE user_id = ?').bind(editor.userId).run()
    expect((await patch(editor, page.id, { title: 'no' })).status).toBe(404)
  })

  it("deleting a row deletes its rights; nobody else's rights are touched", async () => {
    const { owner, page } = await setup()
    const other = await setup()
    const friend = await newUser('friend')
    await grant(owner, page.id, friend, 'reader')
    await grant(other.owner, other.page.id, friend, 'reader')
    const count = async () => (await env.DB.prepare('SELECT count(*) AS n FROM example_right WHERE user_id = ?').bind(friend.userId).first<{ n: number }>())!.n
    expect(await count()).toBe(2)
    // a stranger's delete of someone else's row removes nothing
    expect((await friend.fetch(`/api/pages/${page.id}`, { method: 'DELETE' })).status).toBe(404)
    expect(await count()).toBe(2)
    expect((await owner.fetch(`/api/pages/${page.id}`, { method: 'DELETE' })).status).toBe(204)
    expect(await count()).toBe(1)
  })

  it('accessOf: the same answer for routes of a site’s own', async () => {
    const { owner, page } = await setup()
    const editor = await newUser('editor-helper')
    await grant(owner, page.id, editor, 'editor')
    const { drizzle } = await import('drizzle-orm/d1')
    const ctx = (userId: string) => ({ db: drizzle(env.DB), env, user: { id: userId }, waitUntil() {} }) as never
    expect(await accessOf(pages, ctx(owner.userId), page.id)).toBe('owner')
    expect(await accessOf(pages, ctx(editor.userId), page.id)).toBe('editor')
    expect(await accessOf(pages, ctx('nobody'), page.id)).toBeNull()
  })

  it('is checked when the resource is defined', () => {
    const base = { ...pages, cache: undefined, meta: undefined } as never as Parameters<typeof defineResource>[0]
    expect(() => defineResource({ ...base, shared: undefined } as never)).toThrow(/needs `shared/)
    expect(() => defineResource({ ...base, access: 'owner' } as never)).toThrow(/only for access "shared"/)
    expect(() => defineResource({ ...base, shared: { ...pages.shared!, ownerFields: ['pinned', 'archived'] } } as never)).toThrow(/visibility.*ownerFields/)
    expect(() => defineResource({ ...base, shared: { ...pages.shared!, ownerFields: ['pinned', 'visibility'] } } as never)).toThrow(/trash column/)
    expect(() => defineResource({ ...base, shared: { ...pages.shared!, editorFields: ['nope'] } } as never)).toThrow(/not a column/)
  })
})
