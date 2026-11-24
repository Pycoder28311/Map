// The demo feature's real tables, through the REAL app (src/index.ts), like the website uses them
import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { Client, eventually, STRONG_PASSWORD } from './helpers'

const uniqueEmail = (name: string) => `${name}-${crypto.randomUUID().slice(0, 8)}@example.com`
const json = async <T = Record<string, unknown>>(res: Response) => (await res.json()) as T
type Row = { id: string; [k: string]: unknown }
type Page = { items: Row[]; nextCursor: string | null }

async function user(name = 'demo') {
  const c = new Client()
  const email = uniqueEmail(name)
  expect((await c.signUp(email)).status).toBe(200)
  const id = await c.userId()
  return Object.assign(c, { email, userId: id })
}

/** An admin signed in again; `passkey` marks the session as a passkey sign-in (admin power) */
async function admin(passkey: boolean) {
  const u = await user('boss')
  await env.DB.prepare("UPDATE user SET role = 'admin' WHERE id = ?").bind(u.userId).run()
  const c = new Client()
  await c.signIn(u.email, STRONG_PASSWORD)
  if (passkey) await env.DB.prepare('UPDATE session SET strong_auth = 1 WHERE user_id = ?').bind(u.userId).run()
  return Object.assign(c, { email: u.email, userId: u.userId })
}

const send = (c: Client, method: string, path: string, body?: unknown) => c.fetch(path, { method, json: body })

describe('demo projects, notes and tags', () => {
  it('full CRUD with relations: create, include, filter, update links, remove', async () => {
    const u = await user()
    const project = await json<Row>(await send(u, 'POST', '/api/demo-projects', { name: 'Home' }))
    const tagA = await json<Row>(await send(u, 'POST', '/api/demo-tags', { name: 'red' }))
    const tagB = await json<Row>(await send(u, 'POST', '/api/demo-tags', { name: 'blue' }))

    const created = await send(u, 'POST', '/api/demo-notes', { title: '  Buy milk ', projectId: project.id, tagIds: [tagA.id] })
    expect(created.status).toBe(201)
    const note = await json<Row>(created)
    expect(note).toMatchObject({ title: 'Buy milk', body: '', done: false, url: null, projectId: project.id })

    const full = await json<Row>(await u.fetch(`/api/demo-notes/${note.id}?include=project,tags`))
    expect(full.project).toMatchObject({ id: project.id, name: 'Home' })
    expect(full.tags).toEqual([{ id: tagA.id, name: 'red' }])

    expect((await json<Page>(await u.fetch(`/api/demo-notes?projectId=${project.id}`))).items.map((n) => n.id)).toEqual([note.id])
    expect((await json<Page>(await u.fetch(`/api/demo-notes?done=false`))).items).toHaveLength(1)

    const updated = await json<Row>(await send(u, 'PATCH', `/api/demo-notes/${note.id}`, { done: true, projectId: null, tagIds: [tagB.id] }))
    expect(updated).toMatchObject({ done: true, projectId: null })
    expect((await json<Row>(await u.fetch(`/api/demo-notes/${note.id}?include=tags`))).tags).toEqual([{ id: tagB.id, name: 'blue' }])

    expect((await send(u, 'DELETE', `/api/demo-notes/${note.id}`)).status).toBe(204)
    expect((await u.fetch(`/api/demo-notes/${note.id}`)).status).toBe(404)
  })

  it('every user sees and links only their own rows', async () => {
    const a = await user('a')
    const b = await user('b')
    const project = await json<Row>(await send(a, 'POST', '/api/demo-projects', { name: 'Secret' }))
    const tag = await json<Row>(await send(a, 'POST', '/api/demo-tags', { name: 'mine' }))
    const note = await json<Row>(await send(a, 'POST', '/api/demo-notes', { title: 'Private' }))

    expect((await b.fetch(`/api/demo-notes/${note.id}`)).status).toBe(404)
    expect((await send(b, 'PATCH', `/api/demo-notes/${note.id}`, { title: 'x' })).status).toBe(404)
    expect((await send(b, 'DELETE', `/api/demo-notes/${note.id}`)).status).toBe(404)
    expect((await json<Page>(await b.fetch('/api/demo-notes'))).items).toEqual([])
    // b can't link a's project or tag to b's own note
    expect((await send(b, 'POST', '/api/demo-notes', { title: 'x', projectId: project.id })).status).toBe(400)
    expect((await send(b, 'POST', '/api/demo-notes', { title: 'x', tagIds: [tag.id] })).status).toBe(400)
    expect((await new Client().fetch('/api/demo-notes')).status).toBe(401)
  })

  it('rules: unknown fields, limits, duplicate tag names', async () => {
    const u = await user()
    expect((await send(u, 'POST', '/api/demo-notes', { title: 'x', userId: 'someone' })).status).toBe(400)
    expect((await send(u, 'POST', '/api/demo-notes', { title: '' })).status).toBe(400)
    expect((await send(u, 'POST', '/api/demo-notes', { title: 'x'.repeat(121) })).status).toBe(400)
    expect((await send(u, 'POST', '/api/demo-notes', { title: 'x', tagIds: Array.from({ length: 11 }, (_, i) => `t${i}`) })).status).toBe(400)
    expect((await send(u, 'POST', '/api/demo-tags', { name: 'same' })).status).toBe(201)
    const dup = await send(u, 'POST', '/api/demo-tags', { name: 'same' })
    expect(dup.status).toBe(409)
    expect((await json<{ code: string }>(dup)).code).toBe('ALREADY_EXISTS')
  })

  it('links: only https / http addresses are saved', async () => {
    const u = await user()
    for (const url of ['javascript:alert(1)', 'data:text/html,x', '//evil.example', 'https://a:b@example.com', 'example.com']) {
      const res = await send(u, 'POST', '/api/demo-notes', { title: 'x', url })
      expect(res.status, url).toBe(400)
      expect((await json<{ code: string }>(res)).code).toBe('VALIDATION_ERROR')
    }
    const ok = await json<Row>(await send(u, 'POST', '/api/demo-notes', { title: 'x', url: ' https://example.com/page ' }))
    expect(ok.url).toBe('https://example.com/page')
    expect((await send(u, 'PATCH', `/api/demo-notes/${ok.id}`, { url: 'javascript:alert(1)' })).status).toBe(400)
    expect((await json<Row>(await send(u, 'PATCH', `/api/demo-notes/${ok.id}`, { url: null }))).url).toBeNull()
  })

  it('only the listed operations exist: no "get one tag", no children route (404 like any unknown path)', async () => {
    const u = await user()
    const tag = await json<Row>(await send(u, 'POST', '/api/demo-tags', { name: 'only' }))
    const project = await json<Row>(await send(u, 'POST', '/api/demo-projects', { name: 'P' }))
    for (const path of [`/api/demo-tags/${tag.id}`, `/api/demo-projects/${project.id}/notes`]) {
      const res = await u.fetch(path)
      expect(res.status, path).toBe(404)
      expect(await res.json()).toEqual({ code: 'NOT_FOUND', message: 'Not found.' })
    }
    // the listed ones work
    expect((await send(u, 'PATCH', `/api/demo-tags/${tag.id}`, { name: 'renamed' })).status).toBe(200)
    expect((await send(u, 'DELETE', `/api/demo-tags/${tag.id}`)).status).toBe(204)
  })

  it('deleting a project keeps its notes (the link is cleared)', async () => {
    const u = await user()
    const project = await json<Row>(await send(u, 'POST', '/api/demo-projects', { name: 'P' }))
    const note = await json<Row>(await send(u, 'POST', '/api/demo-notes', { title: 'N', projectId: project.id }))
    expect((await send(u, 'DELETE', `/api/demo-projects/${project.id}`)).status).toBe(204)
    expect((await json<Row>(await u.fetch(`/api/demo-notes/${note.id}`))).projectId).toBeNull()
  })
})

describe('demo announcements (admin only)', () => {
  it('users and password-session admins are refused; passkey admins can do everything, audited', async () => {
    const u = await user()
    expect((await u.fetch('/api/admin/demo-announcements')).status).toBe(403)
    expect((await send(u, 'POST', '/api/admin/demo-announcements', { title: 'x' })).status).toBe(403)
    // not served outside /api/admin
    expect((await u.fetch('/api/demo-announcements')).status).toBe(404)

    const weak = await admin(false)
    const refused = await weak.fetch('/api/admin/demo-announcements')
    expect(refused.status).toBe(403)
    expect((await json<{ code: string }>(refused)).code).toBe('ADMIN_REAUTH_REQUIRED')

    const boss = await admin(true)
    const created = await send(boss, 'POST', '/api/admin/demo-announcements', { title: 'Hello', body: 'World' })
    expect(created.status).toBe(201)
    const row = await json<Row>(created)
    expect((await json<Page>(await boss.fetch('/api/admin/demo-announcements'))).items.some((i) => i.id === row.id)).toBe(true)
    expect((await boss.fetch(`/api/admin/demo-announcements/${row.id}`)).status).toBe(404) // no "get one" (operations)
    expect((await send(boss, 'PATCH', `/api/admin/demo-announcements/${row.id}`, { title: 'Hi' })).status).toBe(200)
    expect((await send(boss, 'DELETE', `/api/admin/demo-announcements/${row.id}`)).status).toBe(204)

    const actions = await eventually(async () => {
      const r = (
        await env.DB.prepare("SELECT action FROM admin_audit WHERE actor_id = ? AND target = 'demo-announcements' ORDER BY created_at")
          .bind(boss.userId)
          .all<{ action: string }>()
      ).results.map((x) => x.action)
      return r.length === 3 ? r : null
    })
    expect([...actions].sort()).toEqual(['create', 'remove', 'update']) // same millisecond possible: order not checked
  })
})
