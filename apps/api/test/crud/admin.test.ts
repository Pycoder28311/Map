import { createScheduledController, env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { ADMIN_SESSION_MAX_AGE_MS, isActiveAdmin } from '@backendformat/shared'
import { auditChanges } from '../../src/auth/audit'
import worker from '../../src/index'
import { newIp } from '../helpers'
import { anonymous, json, newAdmin, newUser, type PageOf } from './helpers'

type Row = { id: string; message?: string; title?: string }

describe('isActiveAdmin: every rule', () => {
  const now = Date.now()
  const admin = { id: 'u', role: 'admin', banned: false, banExpires: null }
  const strong = { strongAuth: true, impersonatedBy: null, createdAt: new Date(now - 60_000) }
  it('needs all five conditions', () => {
    expect(isActiveAdmin(admin, strong, now)).toBe(true)
    expect(isActiveAdmin(null, strong, now)).toBe(false)
    expect(isActiveAdmin(admin, null, now)).toBe(false)
    expect(isActiveAdmin({ ...admin, role: 'user' }, strong, now)).toBe(false)
    expect(isActiveAdmin({ ...admin, role: 'Admin' }, strong, now)).toBe(false)
    expect(isActiveAdmin({ ...admin, role: 'admin,user' }, strong, now)).toBe(false)
    expect(isActiveAdmin({ ...admin, banned: true }, strong, now)).toBe(false) // banned forever
    expect(isActiveAdmin({ ...admin, banned: true, banExpires: new Date(now + 1000) }, strong, now)).toBe(false)
    expect(isActiveAdmin({ ...admin, banned: true, banExpires: new Date(now - 1000) }, strong, now)).toBe(true) // ban ended
    expect(isActiveAdmin(admin, { ...strong, impersonatedBy: 'other' }, now)).toBe(false)
    expect(isActiveAdmin(admin, { ...strong, strongAuth: false }, now)).toBe(false)
    expect(isActiveAdmin(admin, { ...strong, strongAuth: null }, now)).toBe(false)
    expect(isActiveAdmin(admin, { ...strong, createdAt: new Date(now - ADMIN_SESSION_MAX_AGE_MS) }, now)).toBe(false)
    expect(isActiveAdmin(admin, { ...strong, createdAt: 'not a date' }, now)).toBe(false)
    expect(isActiveAdmin(admin, { ...strong, createdAt: new Date(now + 3_600_000) }, now)).toBe(false) // in the future
  })
})

describe('admin power in CRUD needs a passkey session', () => {
  it('an admin signed in with only a password is treated exactly like a user', async () => {
    const weak = await newAdmin({ passkey: false })
    const strong = await newAdmin()
    const alice = await newUser('alice')
    const post = await json<Row>(await alice.post('/api/posts', { title: 'mine' }))

    expect((await weak.fetch('/api/audit')).status).toBe(403)
    expect((await weak.post('/api/audit', { message: 'x' })).status).toBe(403)
    expect((await weak.post('/api/categories', { name: 'nope' })).status).toBe(403)
    expect((await weak.fetch(`/api/posts/${post.id}`, { method: 'DELETE' })).status).not.toBe(204)

    expect((await strong.post('/api/audit', { message: 'ok' })).status).toBe(201)
    expect((await strong.fetch(`/api/posts/${post.id}`, { method: 'DELETE' })).status).toBe(204)
  })

  it('an admin demoted inside the 60-second cookie window loses access on the next request', async () => {
    const admin = await newAdmin()
    expect((await admin.fetch('/api/audit')).status).toBe(200)
    await env.DB.prepare("UPDATE user SET role = 'user' WHERE id = ?").bind(admin.userId).run()
    expect((await admin.fetch('/api/audit')).status).toBe(403)
    expect((await admin.post('/api/audit', { message: 'x' })).status).toBe(403)
  })

  it('a revoked admin session stops at once (signed out elsewhere)', async () => {
    const admin = await newAdmin()
    expect((await admin.fetch('/api/audit')).status).toBe(200)
    await env.DB.prepare('DELETE FROM session WHERE user_id = ?').bind(admin.userId).run()
    expect((await admin.fetch('/api/audit')).status).toBe(401)
  })
})

describe('/api/admin', () => {
  it('signed out 401, users 403, password-only admins 403 (reauth), passkey admins allowed', async () => {
    const user = await newUser('u')
    const weak = await newAdmin({ passkey: false })
    const strong = await newAdmin()
    for (const path of ['/api/admin/audit-log', '/api/admin/audit', '/api/admin/nothing-here']) {
      expect((await anonymous().fetch(path)).status).toBe(401)
      expect((await user.fetch(path)).status).toBe(403)
      const r = await weak.fetch(path)
      expect(r.status).toBe(403)
      expect((await json<{ code: string }>(r)).code).toBe('ADMIN_REAUTH_REQUIRED')
    }
    expect((await anonymous().post('/api/admin/audit', { message: 'x' })).status).toBe(401)
    expect((await user.post('/api/admin/audit', { message: 'x' })).status).toBe(403)
    expect((await strong.fetch('/api/admin/audit-log')).status).toBe(200)
    expect((await strong.fetch('/api/admin/audit')).status).toBe(200)
    expect((await strong.fetch('/api/admin/nothing-here')).status).toBe(404)
  })

  it('answers are never cached', async () => {
    const strong = await newAdmin()
    expect((await strong.fetch('/api/admin/audit-log')).headers.get('cache-control')).toBe('no-store')
  })

  it('every admin write goes to the audit log; reads and failed writes do not', async () => {
    const admin = await newAdmin()
    const created = await json<Row>(await admin.post('/api/admin/audit', { message: 'first' }))
    expect((await admin.fetch(`/api/admin/audit/${created.id}`, { method: 'PATCH', json: { message: 'second' } })).status).toBe(200)
    expect((await admin.fetch(`/api/admin/audit/${created.id}`)).status).toBe(200)
    expect((await admin.post('/api/admin/audit', { nope: true })).status).toBe(400)
    expect((await admin.fetch(`/api/admin/audit/${created.id}`, { method: 'DELETE' })).status).toBe(204)

    const rows = await eventuallyRows(admin.userId, 3)
    expect(rows.map((r) => r.action)).toEqual(['create', 'update', 'remove'])
    expect(rows.every((r) => r.target === 'audit' && r.target_id === created.id)).toBe(true)
    expect(JSON.parse(rows[1]!.changes!)).toEqual({ message: 'second' })

    // the audit log page lists them, newest first, with the admin's email
    const page = await json<PageOf<{ action: string; actorEmail: string }> & { nextBefore: number | null }>(
      await admin.fetch('/api/admin/audit-log?target=audit&targetId=' + created.id),
    )
    expect(page.items.map((i) => i.action)).toEqual(['remove', 'update', 'create'])
    expect(page.items[0]!.actorEmail).toBe(admin.email)
    expect((await admin.fetch('/api/admin/audit-log?limit=1000')).status).toBe(400)
  })

  it('normal users writing their own data leave no audit rows', async () => {
    const alice = await newUser('alice')
    expect((await alice.post('/api/notes', { title: 'x' })).status).toBe(201)
    await new Promise((r) => setTimeout(r, 100))
    expect(await env.DB.prepare('SELECT 1 FROM admin_audit WHERE actor_id = ?').bind(alice.userId).first()).toBeNull()
  })
})

async function eventuallyRows(actorId: string, n: number) {
  const end = Date.now() + 2000
  for (;;) {
    const rows = (
      await env.DB.prepare('SELECT * FROM admin_audit WHERE actor_id = ? ORDER BY created_at, rowid').bind(actorId).all<Record<string, string>>()
    ).results
    if (rows.length >= n || Date.now() > end) return rows
    await new Promise((r) => setTimeout(r, 25))
  }
}

describe('audit log storage', () => {
  it('hides secrets and caps the size', () => {
    expect(auditChanges({ email: 'a@b.c', password: 'secret!', newPassword: 'x', nested: { apiKey: 'k', token: 't' } })).toBe(
      JSON.stringify({ email: 'a@b.c', password: '[hidden]', newPassword: '[hidden]', nested: { apiKey: '[hidden]', token: '[hidden]' } }),
    )
    expect(auditChanges(null)).toBeNull()
    expect(auditChanges({})).toBeNull()
    expect(auditChanges({ text: 'x'.repeat(10_000) })!.length).toBeLessThan(300)
    expect(auditChanges({ list: Array.from({ length: 500 }, (_, i) => `item-${i}`) })!.length).toBeLessThanOrEqual(2001)
  })

  it('the daily cleanup deletes audit rows older than 1 year only', async () => {
    const old = Date.now() - 366 * 24 * 60 * 60 * 1000
    await env.DB.prepare(
      "INSERT INTO admin_audit (id, action, target, created_at) VALUES ('a-old', 'x', 'user', ?), ('a-new', 'x', 'user', ?)",
    )
      .bind(old, Date.now() - 300 * 24 * 60 * 60 * 1000)
      .run()
    await worker.scheduled(createScheduledController(), env)
    const ids = (await env.DB.prepare("SELECT id FROM admin_audit WHERE id IN ('a-old','a-new')").all()).results.map((r) => r.id)
    expect(ids).toEqual(['a-new'])
  })
})

// Cloudflare's limiter counts in fixed 60-second windows: 2 × limit + 1 requests always put more than
// the limit in one window, even if the test runs across a window boundary.
describe('rate limits', () => {
  it('admin routes: 60 per minute per session, even from many IPs', async () => {
    const admin = await newAdmin()
    const statuses: number[] = []
    for (let i = 0; i < 121; i++) {
      admin.ip = newIp() // a new IP each time: only the per-session admin limit can stop it
      statuses.push((await admin.fetch('/api/admin/audit-log?limit=1')).status)
    }
    expect(statuses.slice(0, 60).every((s) => s === 200)).toBe(true)
    expect(statuses).toContain(429)
  })

  it('passkey options (each stores a challenge): 5 per minute per IP', async () => {
    const anon = anonymous()
    const statuses: number[] = []
    for (let i = 0; i < 11; i++) statuses.push((await anon.fetch('/api/auth/passkey/generate-authenticate-options')).status)
    expect(statuses.slice(0, 5)).toEqual([200, 200, 200, 200, 200])
    expect(statuses).toContain(429)
  })
})
