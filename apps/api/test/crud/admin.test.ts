import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { ADMIN_SESSION_MAX_AGE_MS, isActiveAdmin } from '@backendformat/shared'
import { newIp } from '../helpers'
import { anonymous, json, newAdmin, newUser } from './helpers'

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
  it('non-admins get 404 (as if nothing were there); password-only admins 403 (reauth); passkey admins allowed', async () => {
    const user = await newUser('u')
    const weak = await newAdmin({ passkey: false })
    const strong = await newAdmin()
    for (const path of ['/api/admin/audit', '/api/admin/nothing-here', '/api/admin']) {
      for (const outsider of [anonymous(), user]) {
        const r = await outsider.fetch(path)
        expect(r.status, path).toBe(404)
        expect(await r.json()).toEqual({ code: 'NOT_FOUND', message: 'Not found.' }) // the same as /api/nothing
      }
      const r = await weak.fetch(path)
      expect(r.status).toBe(403)
      expect((await json<{ code: string }>(r)).code).toBe('ADMIN_REAUTH_REQUIRED')
    }
    expect((await anonymous().post('/api/admin/audit', { message: 'x' })).status).toBe(404)
    expect((await user.post('/api/admin/audit', { message: 'x' })).status).toBe(404)
    expect((await strong.fetch('/api/admin/audit')).status).toBe(200)
    expect((await strong.fetch('/api/admin/nothing-here')).status).toBe(404)
  })

  it('a normal user gets nothing from an admin table, not even a hint that it exists', async () => {
    const strong = await newAdmin()
    const row = await json<Row>(await strong.post('/api/admin/audit', { message: 'secret' }))
    const user = await newUser('u2')
    for (const [method, path] of [
      ['GET', `/api/admin/audit/${row.id}`],
      ['PATCH', `/api/admin/audit/${row.id}`],
      ['DELETE', `/api/admin/audit/${row.id}`],
    ] as const) {
      const res = await user.fetch(path, { method, ...(method === 'PATCH' && { json: { message: 'x' } }) })
      expect(res.status, `${method} ${path}`).toBe(404)
      expect(await res.text()).not.toContain('secret')
    }
    expect((await json<Row>(await strong.fetch(`/api/admin/audit/${row.id}`))).message).toBe('secret') // untouched
  })

  it('answers are never cached', async () => {
    const strong = await newAdmin()
    expect((await strong.fetch('/api/admin/audit')).headers.get('cache-control')).toBe('no-store')
  })

  it('the old admin audit log is gone (no table, no route)', async () => {
    const strong = await newAdmin()
    expect((await strong.fetch('/api/admin/audit-log')).status).toBe(404)
    expect(await env.DB.prepare("SELECT 1 FROM sqlite_master WHERE name = 'admin_audit'").first()).toBeNull()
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
      statuses.push((await admin.fetch('/api/admin/audit?limit=1')).status)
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
