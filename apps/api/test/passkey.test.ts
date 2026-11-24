import { isActiveAdmin } from '@backendformat/shared'
import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { Client, eventually, STRONG_PASSWORD } from './helpers'
import { PasskeyDevice } from './passkey-device'

const uniqueEmail = (name: string) => `${name}-${crypto.randomUUID().slice(0, 8)}@example.com`
const json = async <T = Record<string, unknown>>(res: Response) => (await res.json()) as T

async function signedUp(name = 'pk') {
  const c = new Client()
  const email = uniqueEmail(name)
  expect((await c.signUp(email)).status).toBe(200)
  const id = await c.userId()
  return Object.assign(c, { email, userId: id })
}

/** The browser's two steps for adding a passkey: options, then the device's answer */
async function addPasskey(c: Client, device: PasskeyDevice, extra: Record<string, unknown> = { password: STRONG_PASSWORD }) {
  const opts = await c.fetch('/api/auth/passkey/generate-register-options')
  if (opts.status !== 200) return opts
  const response = await device.register(await json<{ challenge: string }>(opts))
  return c.post('/api/auth/passkey/verify-registration', { response, name: 'Test device', ...extra })
}

/** The browser's two steps for signing in with a passkey */
async function passkeySignIn(c: Client, device: PasskeyDevice, origin?: string) {
  const opts = await c.fetch('/api/auth/passkey/generate-authenticate-options')
  expect(opts.status).toBe(200)
  const response = await device.signIn(await json<{ challenge: string }>(opts), { origin })
  return c.post('/api/auth/passkey/verify-authentication', { response })
}

const strongFlags = async (userId: string) =>
  (await env.DB.prepare('SELECT strong_auth AS s FROM session WHERE user_id = ? ORDER BY created_at').bind(userId).all<{ s: number | null }>())
    .results.map((r) => r.s)

const makeAdmin = (userId: string) => env.DB.prepare("UPDATE user SET role = 'admin' WHERE id = ?").bind(userId).run()

describe('passkeys', () => {
  it('add a passkey with the password, then sign in with it: only that session is strong', async () => {
    const u = await signedUp()
    const device = new PasskeyDevice()
    expect((await addPasskey(u, device)).status).toBe(200)
    expect(await env.DB.prepare('SELECT 1 FROM passkey WHERE user_id = ?').bind(u.userId).first()).not.toBeNull()

    const c = new Client()
    expect((await passkeySignIn(c, device)).status).toBe(200)
    expect((await c.fetch('/api/me/events')).status).toBe(200)
    expect(await strongFlags(u.userId)).toEqual([0, 1]) // the password sign-up: 0; the passkey sign-in: 1

    const types = await eventually(async () => {
      const rows = (await env.DB.prepare('SELECT type, detail FROM auth_event WHERE user_id = ?').bind(u.userId).all<{ type: string; detail: string }>()).results
      return rows.some((r) => r.type === 'sign_in' && r.detail === 'passkey') && rows.some((r) => r.type === 'passkey_added') ? rows : null
    })
    expect(types.length).toBeGreaterThan(0)
  })

  it('adding the first passkey needs the correct password', async () => {
    const u = await signedUp()
    expect((await addPasskey(u, new PasskeyDevice(), {})).status).toBe(400)
    expect((await addPasskey(u, new PasskeyDevice(), { password: 'wrong-password-123' })).status).toBe(400)
    expect(await env.DB.prepare('SELECT 1 FROM passkey WHERE user_id = ?').bind(u.userId).first()).toBeNull()
  })

  it('refuses a device that skipped the biometric/PIN (user verification)', async () => {
    const u = await signedUp()
    expect((await addPasskey(u, new PasskeyDevice(undefined, undefined, false))).status).toBe(400)
  })

  it('refuses a sign-in made for another website (origin)', async () => {
    const u = await signedUp()
    const device = new PasskeyDevice()
    expect((await addPasskey(u, device)).status).toBe(200)
    expect((await passkeySignIn(new Client(), device, 'https://evil.example')).status).not.toBe(200)
  })

  it('no request can make its session strong', async () => {
    const c = new Client()
    const email = uniqueEmail('forge')
    const res = await c.post('/api/auth/sign-up/email', { email, password: STRONG_PASSWORD, name: 'X', strongAuth: true })
    const id = res.status === 200 ? await c.userId() : null
    if (id) expect(await strongFlags(id)).toEqual([0])
    // the endpoint that edits session fields is switched off
    const u = await signedUp()
    expect((await u.post('/api/auth/update-session', { strongAuth: true })).status).toBe(404)
    expect(await strongFlags(u.userId)).toEqual([0])
  })

  it("a passkey session can't be created by registering (createSession is refused)", async () => {
    const u = await signedUp()
    expect((await addPasskey(u, new PasskeyDevice(), { password: STRONG_PASSWORD, createSession: true })).status).toBe(400)
  })
})

describe('admins and passkeys', () => {
  it('an admin gets admin power only from a passkey sign-in', async () => {
    const u = await signedUp('boss')
    await makeAdmin(u.userId)
    const device = new PasskeyDevice()
    expect((await addPasskey(u, device)).status).toBe(200)

    // password session: an admin by role, but no admin power
    const weak = new Client()
    await weak.signIn(u.email)
    // the website's rule (shared isActiveAdmin on its get-session copy) gives the server's answer
    const weakSession = await weak.session()
    expect(isActiveAdmin(weakSession?.user, weakSession?.session)).toBe(false)
    const r1 = await weak.fetch('/api/admin/audit-log')
    expect(r1.status).toBe(403)
    expect((await json<{ code: string }>(r1)).code).toBe('ADMIN_REAUTH_REQUIRED')
    expect((await weak.fetch('/api/auth/admin/list-users')).status).toBe(403)

    // passkey session: admin power
    const strong = new Client()
    expect((await passkeySignIn(strong, device)).status).toBe(200)
    const strongSession = await strong.session()
    expect(isActiveAdmin(strongSession?.user, strongSession?.session)).toBe(true)
    expect(strongSession?.session.strongAuth).toBe(true)
    expect((await strong.fetch('/api/admin/audit-log')).status).toBe(200)
    expect((await strong.fetch('/api/auth/admin/list-users')).status).toBe(200)
  })

  it('an admin who has a passkey can add or remove passkeys only from a passkey session', async () => {
    const u = await signedUp('boss')
    await makeAdmin(u.userId)
    const first = new PasskeyDevice()
    expect((await addPasskey(u, first)).status).toBe(200)

    // a stolen password (fresh password session, correct password) can't add the attacker's passkey…
    const weak = new Client()
    await weak.signIn(u.email)
    const add = await addPasskey(weak, new PasskeyDevice())
    expect(add.status).toBe(403)
    expect((await json<{ code: string }>(add)).code).toBe('PASSKEY_SESSION_REQUIRED')
    // …nor remove the owner's
    const pk = await env.DB.prepare('SELECT id FROM passkey WHERE user_id = ?').bind(u.userId).first<{ id: string }>()
    expect((await weak.post('/api/auth/passkey/delete-passkey', { id: pk!.id, password: STRONG_PASSWORD })).status).toBe(403)

    // from a passkey session: both work, without the password
    const strong = new Client()
    expect((await passkeySignIn(strong, first)).status).toBe(200)
    expect((await addPasskey(strong, new PasskeyDevice(), {})).status).toBe(200)
    expect((await strong.post('/api/auth/passkey/delete-passkey', { id: pk!.id })).status).toBe(200)
    expect((await env.DB.prepare('SELECT count(*) AS n FROM passkey WHERE user_id = ?').bind(u.userId).first<{ n: number }>())!.n).toBe(1)
  })

  it('admin power ends at once when the role is removed, the account is banned, or after 12 hours', async () => {
    const u = await signedUp('boss')
    await makeAdmin(u.userId)
    const device = new PasskeyDevice()
    expect((await addPasskey(u, device)).status).toBe(200)
    const strong = new Client()
    expect((await passkeySignIn(strong, device)).status).toBe(200)
    expect((await strong.fetch('/api/admin/audit-log')).status).toBe(200)

    // demoted while the 60-second cookie copy still says "admin": refused on the very next request
    await env.DB.prepare("UPDATE user SET role = 'user' WHERE id = ?").bind(u.userId).run()
    expect((await strong.fetch('/api/admin/audit-log')).status).toBe(403)
    expect((await strong.fetch('/api/auth/admin/list-users')).status).toBe(403)
    await makeAdmin(u.userId)
    expect((await strong.fetch('/api/admin/audit-log')).status).toBe(200)

    // banned
    await env.DB.prepare('UPDATE user SET banned = 1, ban_expires = NULL WHERE id = ?').bind(u.userId).run()
    expect((await strong.fetch('/api/admin/audit-log')).status).not.toBe(200)
    await env.DB.prepare('UPDATE user SET banned = 0 WHERE id = ?').bind(u.userId).run()
    expect((await strong.fetch('/api/admin/audit-log')).status).toBe(200)

    // the passkey sign-in was 12 hours ago
    await env.DB.prepare('UPDATE session SET created_at = ? WHERE user_id = ? AND strong_auth = 1')
      .bind(Date.now() - 12 * 60 * 60 * 1000 - 1000, u.userId)
      .run()
    expect((await strong.fetch('/api/admin/audit-log')).status).toBe(403)
    expect((await strong.fetch('/api/admin/audit-log')).status).toBe(403)
  })

  it('impersonation and setting other users’ passwords are switched off', async () => {
    const u = await signedUp('boss')
    await makeAdmin(u.userId)
    const device = new PasskeyDevice()
    expect((await addPasskey(u, device)).status).toBe(200)
    const strong = new Client()
    expect((await passkeySignIn(strong, device)).status).toBe(200)
    const other = await signedUp('victim')
    expect((await strong.post('/api/auth/admin/impersonate-user', { userId: other.userId })).status).toBe(404)
    expect((await strong.post('/api/auth/admin/set-user-password', { userId: other.userId, newPassword: 'Another#Pass123' })).status).toBe(404)
  })

  it('admin actions through Better Auth go to the audit log', async () => {
    const u = await signedUp('boss')
    await makeAdmin(u.userId)
    const device = new PasskeyDevice()
    expect((await addPasskey(u, device)).status).toBe(200)
    const strong = new Client()
    expect((await passkeySignIn(strong, device)).status).toBe(200)
    const other = await signedUp('target')
    expect((await strong.post('/api/auth/admin/set-role', { userId: other.userId, role: 'user' })).status).toBe(200)
    const row = await eventually(() =>
      env.DB.prepare("SELECT * FROM admin_audit WHERE actor_id = ? AND action = 'set-role'").bind(u.userId).first<Record<string, string>>(),
    )
    expect(row.target).toBe('user')
    expect(row.target_id).toBe(other.userId)
    expect(JSON.parse(row.changes!)).toMatchObject({ role: 'user' })

    expect((await strong.post('/api/auth/admin/ban-user', { userId: other.userId, banReason: 'spam' })).status).toBe(200)
    const banned = await eventually(() =>
      env.DB.prepare("SELECT changes FROM admin_audit WHERE actor_id = ? AND action = 'ban-user'").bind(u.userId).first<{ changes: string }>(),
    )
    expect(JSON.parse(banned.changes)).toMatchObject({ userId: other.userId, banReason: 'spam' })
    // creating users (with a password) is not an admin power of this site: 404
    expect((await strong.post('/api/auth/admin/create-user', { email: uniqueEmail('made'), password: STRONG_PASSWORD, name: 'Made' })).status).toBe(404)

    const page = await json<{ items: { action: string; actorEmail: string }[] }>(await strong.fetch('/api/admin/audit-log'))
    expect(page.items.some((i) => i.action === 'set-role' && i.actorEmail === u.email)).toBe(true)
  })
})
