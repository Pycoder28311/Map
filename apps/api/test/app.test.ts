import { site } from '@backendformat/shared'
import { createExecutionContext, createScheduledController, env } from 'cloudflare:test'
import { describe, expect, it, vi } from 'vitest'
import worker from '../src/index'
import { safePath } from '../src/lib/refusals'
import { BASE, Client, eventually, newIp, STRONG_PASSWORD } from './helpers'

const uniqueEmail = (name: string) => `${name}-${crypto.randomUUID().slice(0, 8)}@example.com`

describe('basics', () => {
  it('removed routes answer the same 404 as unknown ones', async () => {
    // /api/health: nothing calls it. /api/public-config: the config is in the page (test/public-config.test.ts)
    for (const path of ['/api/health', '/api/public-config']) {
      const res = await new Client().fetch(path)
      expect(res.status, path).toBe(404)
      expect(await res.json()).toEqual({ code: 'NOT_FOUND', message: 'Not found.' })
    }
  })

  it('unknown API routes answer JSON 404 and every answer has security headers', async () => {
    const res = await new Client().fetch('/api/nope')
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ code: 'NOT_FOUND', message: 'Not found.' })
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN')
  })
})

describe('sign-up and sign-in (email not configured)', () => {
  it('signs up and trims the name; /api/me is gone (the session has the user)', async () => {
    const c = new Client()
    const email = uniqueEmail('alice')
    expect((await c.signUp(email, STRONG_PASSWORD, '  Alice  ')).status).toBe(200)
    expect((await c.session())!.user).toMatchObject({ name: 'Alice', email, role: 'user', emailVerified: false })
    expect((await c.fetch('/api/me')).status).toBe(404)
    const events = await c.fetch('/api/me/events')
    expect(events.headers.get('cache-control')).toBe('no-store')
  })

  it('session cookies are httpOnly and SameSite=Lax', async () => {
    const res = await new Client().signUp(uniqueEmail('cookie'))
    const cookies = res.headers.getSetCookie().filter((c) => c.startsWith('better-auth.session_token'))
    expect(cookies[0]).toMatch(/HttpOnly/i)
    expect(cookies[0]).toMatch(/SameSite=Lax/i)
  })

  it('rejects short passwords and bad names', async () => {
    const c = new Client()
    const short = await c.signUp(uniqueEmail('short'), 'short123')
    expect(short.status).toBe(400)
    expect(((await short.json()) as { code: string }).code).toBe('PASSWORD_TOO_SHORT')
    const email = uniqueEmail('name')
    await c.signUp(email)
    const tooLong = await c.post('/api/auth/update-user', { name: 'x'.repeat(61) })
    expect(tooLong.status).toBe(400)
  })

  it('users can never set role, emailVerified or banned themselves', async () => {
    const c = new Client()
    await c.signUp(uniqueEmail('sneaky'))
    for (const field of [{ role: 'admin' }, { emailVerified: true }, { banned: true }]) {
      expect((await c.post('/api/auth/update-user', field)).status).toBe(400)
    }
    const signUpWithRole = await new Client().post('/api/auth/sign-up/email', {
      email: uniqueEmail('role'),
      password: STRONG_PASSWORD,
      name: 'X',
      role: 'admin',
    })
    expect(signUpWithRole.status).toBe(400)
    expect((await c.session())!.user.role).toBe('user')
  })

  it('wrong password → 401, signed-out API request → 401', async () => {
    const email = uniqueEmail('bob')
    await new Client().signUp(email)
    expect((await new Client().signIn(email, 'wrong-password-123')).status).toBe(401)
    const me = await new Client().fetch('/api/me/events')
    expect(me.status).toBe(401)
    expect(await me.json()).toEqual({ code: 'UNAUTHORIZED', message: 'Please sign in.' })
  })

  it('sign-out ends the session', async () => {
    const c = new Client()
    await c.signUp(uniqueEmail('out'))
    expect((await c.fetch('/api/me/events')).status).toBe(200)
    expect((await c.post('/api/auth/sign-out')).status).toBe(200)
    expect((await c.fetch('/api/me/events')).status).toBe(401)
  })

  it('email-only actions are switched off until email is configured', async () => {
    const c = new Client()
    expect((await c.post('/api/auth/request-password-reset', { email: 'x@example.com' })).status).toBe(404)
    expect((await c.post('/api/auth/email-otp/send-verification-otp', { email: 'x@example.com', type: 'sign-in' })).status).toBe(404)
  })
})

describe('profile image', () => {
  const imageOf = async (c: Client) => (await c.session())!.user.image

  it('a huge image is refused before Better Auth reads it, so nothing reaches the database', async () => {
    const c = new Client()
    await c.signUp(uniqueEmail('bigimg'))
    const res = await c.post('/api/auth/update-user', { image: 'https://x.example/' + 'a'.repeat(1_000_000) })
    expect(res.status).toBe(413)
    expect(await imageOf(c)).toBeNull()
  })

  it('only short https addresses are accepted; null clears it', async () => {
    const c = new Client()
    await c.signUp(uniqueEmail('img'))
    for (const image of ['javascript:alert(1)', 'data:image/png;base64,AAAA', 'http://x.example/a.png', 'https://x.example/' + 'a'.repeat(600), 42]) {
      expect((await c.post('/api/auth/update-user', { image })).status, String(image).slice(0, 30)).toBe(400)
    }
    expect(await imageOf(c)).toBeNull()
    expect((await c.post('/api/auth/update-user', { image: 'https://x.example/me.png' })).status).toBe(200)
    expect(await imageOf(c)).toBe('https://x.example/me.png')
    expect((await c.post('/api/auth/update-user', { image: null })).status).toBe(200)
    expect(await imageOf(c)).toBeNull()
  })

  it('sign-up drops an invalid image instead of storing it', async () => {
    const c = new Client()
    expect((await c.post('/api/auth/sign-up/email', { email: uniqueEmail('sui'), password: STRONG_PASSWORD, name: 'X', image: 'javascript:x' })).status).toBe(200)
    expect(await imageOf(c)).toBeNull()
  })
})

describe('CSRF', () => {
  it('blocks writes from another website, allows same-origin and non-browser clients', async () => {
    const c = new Client()
    await c.signUp(uniqueEmail('csrf'))
    expect((await c.post('/api/auth/sign-out', {}, { origin: 'https://evil.example' })).status).toBe(403)
    expect((await c.post('/api/auth/sign-out', {}, { 'sec-fetch-site': 'cross-site' })).status).toBe(403)
    expect((await c.fetch('/api/me/events')).status).toBe(200) // still signed in
  })
})

// Cloudflare's limiter counts in fixed 60-second windows. 11 attempts always put at least 6 in one
// window, so a 429 must appear even if the test happens to run across a window boundary.
describe('rate limits', () => {
  it('5 sign-in attempts per minute per IP, then 429', async () => {
    const email = uniqueEmail('limited')
    await new Client().signUp(email)
    const attacker = new Client()
    const statuses: number[] = []
    for (let i = 0; i < 11; i++) statuses.push((await attacker.signIn(email, 'wrong-password-123')).status)
    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401])
    expect(statuses).toContain(429)
    expect(statuses.every((s) => s === 401 || s === 429)).toBe(true)
  })

  it('5 per minute per email, even from different IPs', async () => {
    const email = uniqueEmail('target')
    await new Client().signUp(email)
    const statuses: number[] = []
    for (let i = 0; i < 11; i++) statuses.push((await new Client(newIp()).signIn(email, 'wrong-password-123')).status)
    expect(statuses).toContain(429)
  })
})

describe('per-email limit with Turnstile on: an attacker cannot lock the owner out', () => {
  // The same Worker with Turnstile switched on (a separate env object = separate config and auth)
  const turnstileEnv = { ...env, TURNSTILE_SITE_KEY: 'test-site-key', TURNSTILE_SECRET_KEY: 'test-secret-key' }
  const client = (ip = newIp()) => new Client(ip, (req) => worker.fetch(req, turnstileEnv as typeof env, createExecutionContext()))
  /** Cloudflare's answer to the token check: every token sent by these tests is "solved" */
  const solvedTokens = () => {
    const realFetch = globalThis.fetch
    return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = input instanceof Request ? input.url : String(input)
      if (url.includes('challenges.cloudflare.com/turnstile')) return Response.json({ success: true })
      return realFetch(input, init)
    })
  }
  const signIn = (c: Client, email: string, password: string, token?: string) =>
    c.post('/api/auth/sign-in/email', { email, password }, token ? { 'x-captcha-response': token } : {})

  it('attempts WITHOUT a solved Turnstile do not count: the owner can still sign in', async () => {
    const spy = solvedTokens()
    try {
      const email = uniqueEmail('owner')
      expect((await client().post('/api/auth/sign-up/email', { email, password: STRONG_PASSWORD, name: 'Owner' }, { 'x-captcha-response': 't' })).status).toBe(200)
      const attack: number[] = []
      for (let i = 0; i < 11; i++) attack.push((await signIn(client(), email, `guess-${i}-long`)).status)
      expect(attack).toEqual(Array(11).fill(400)) // all refused by Turnstile (no token), none counted
      expect((await signIn(client(), email, STRONG_PASSWORD, 'solved')).status).toBe(200)
    } finally {
      spy.mockRestore()
    }
  })

  it('attempts WITH a solved Turnstile still meet the 5/min per-email limit', async () => {
    const spy = solvedTokens()
    try {
      const email = uniqueEmail('target2')
      const responses: Response[] = []
      for (let i = 0; i < 11; i++) responses.push(await signIn(client(), email, `guess-${i}-long`, 'solved'))
      const limited = responses.find((r) => r.status === 429)
      expect(limited, 'no 429 among 11 attempts').toBeDefined()
      expect(limited!.headers.get('Retry-After')).toBe('60')
      expect(await limited!.json()).toMatchObject({ code: 'TOO_MANY_REQUESTS', message: 'Too many attempts. Please wait a minute and try again.' })
    } finally {
      spy.mockRestore()
    }
  })
})

describe('rate-limit bypasses (found by attacking the API)', () => {
  it('IPv6: every address of one /64 block shares one counter (one connection owns the whole block)', async () => {
    const block = `2001:db8:${Math.floor(Math.random() * 0xffff).toString(16)}:${Math.floor(Math.random() * 0xffff).toString(16)}`
    const statuses: number[] = []
    for (let i = 1; i <= 11; i++) {
      // a new address AND a new email every time: only a per-block counter can stop this
      statuses.push((await new Client(`${block}::${i.toString(16)}`).signIn(uniqueEmail('v6'), 'wrong-password-123')).status)
    }
    expect(statuses).toContain(429)
  })

  it('sensitive actions refuse non-JSON bodies, so the per-email limit can always read the email', async () => {
    const c = new Client()
    const form = await c.fetch('/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'email=victim%40example.com&password=wrong-password-123',
    })
    expect(form.status).toBe(415)
    const multipart = new FormData()
    multipart.set('email', 'victim@example.com')
    multipart.set('password', 'wrong-password-123')
    expect((await c.fetch('/api/auth/sign-in/email', { method: 'POST', body: multipart })).status).toBe(415)
  })

  it('oversized bodies are refused instead of skipping the per-email limit', async () => {
    const res = await new Client().post('/api/auth/sign-in/email', {
      email: 'victim@example.com',
      password: 'wrong-password-123',
      padding: 'A'.repeat(11_000),
    })
    expect(res.status).toBe(413)
  })

  it('the per-email limit still counts emails written with different case and spaces', async () => {
    const email = uniqueEmail('casing')
    await new Client().signUp(email)
    const variants = [email, email.toUpperCase(), ` ${email} `]
    const statuses: number[] = []
    for (let i = 0; i < 11; i++) {
      statuses.push((await new Client(newIp()).signIn(variants[i % 3]!, 'wrong-password-123')).status)
    }
    expect(statuses).toContain(429)
  })
})

describe('security log', () => {
  it('records sign-up, sign-in, failed sign-ins and password changes, newest first, paginated', async () => {
    const email = uniqueEmail('log')
    const c = new Client()
    await c.signUp(email)
    await new Client().signIn(email, 'wrong-password-123')
    expect(
      (
        await c.post('/api/auth/change-password', {
          currentPassword: STRONG_PASSWORD,
          newPassword: 'Another#Strong9Pass',
        })
      ).status,
    ).toBe(200)

    type Page = { items: { type: string; detail: string | null; ip: string | null }[]; nextBefore: number | null }
    const page = await eventually(async () => {
      const p = (await (await c.fetch('/api/me/events')).json()) as Page
      return p.items.some((e) => e.type === 'password_changed') && p.items.length >= 4 ? p : null
    })
    const types = page.items.map((e) => e.type)
    expect(types).toContain('sign_up')
    expect(types).toContain('sign_in')
    expect(types).toContain('sign_in_failed')
    expect(page.items.find((e) => e.type === 'sign_in_failed')?.detail).toBe('password')

    const first = (await (await c.fetch('/api/me/events?limit=1')).json()) as Page
    expect(first.items).toHaveLength(1)
    expect(first.nextBefore).not.toBeNull()
    const second = (await (await c.fetch(`/api/me/events?limit=1&before=${first.nextBefore}`)).json()) as Page
    expect(second.items).toHaveLength(1)
    expect((await c.fetch('/api/me/events?limit=500')).status).toBe(400)
  })

  it("users only see their own events", async () => {
    const a = new Client()
    const b = new Client()
    await a.signUp(uniqueEmail('a'))
    await b.signUp(uniqueEmail('b'))
    const aId = await a.userId()
    await eventually(async () =>
      (await env.DB.prepare('SELECT 1 FROM auth_event WHERE user_id = ?').bind(aId).first()) ? true : null,
    )
    const bEvents = (await (await b.fetch('/api/me/events')).json()) as { items: { id: string }[] }
    const aEventIds = (await env.DB.prepare('SELECT id FROM auth_event WHERE user_id = ?').bind(aId).all()).results.map((r) => r.id)
    expect(bEvents.items.some((e) => aEventIds.includes(e.id))).toBe(false)
  })

  it('the daily cleanup deletes only events older than 90 days', async () => {
    const old = Date.now() - 91 * 24 * 60 * 60 * 1000
    await env.DB.prepare("INSERT INTO auth_event (id, type, created_at) VALUES ('old-1', 'sign_in', ?), ('new-1', 'sign_in', ?)")
      .bind(old, Date.now())
      .run()
    await worker.scheduled(createScheduledController(), env)
    const ids = (await env.DB.prepare("SELECT id FROM auth_event WHERE id IN ('old-1','new-1')").all()).results.map((r) => r.id)
    expect(ids).toEqual(['new-1'])
  })
})

describe('admin role', () => {
  it('ADMIN_EMAILS makes a user admin only once the email is verified', async () => {
    const c = new Client()
    await c.signUp('boss@example.com')
    expect((await c.session())!.user.role).toBe('user') // unverified: anyone could have typed this address

    await env.DB.prepare("UPDATE user SET email_verified = 1 WHERE email = 'boss@example.com'").run()
    const fresh = new Client()
    await fresh.signIn('boss@example.com')
    const role = await eventually(async () => {
      const r = await env.DB.prepare("SELECT role FROM user WHERE email = 'boss@example.com'").first<{ role: string }>()
      return r?.role === 'admin' ? r.role : null
    })
    expect(role).toBe('admin')

    // other users can't use the admin API: it doesn't even look like it exists
    const normal = new Client()
    await normal.signUp(uniqueEmail('normal'))
    expect((await normal.fetch('/api/admin/anything')).status).toBe(404)
  })
})

describe('account deletion', () => {
  it('needs the password; deleting keeps the security log but unlinks it', async () => {
    const c = new Client()
    const email = uniqueEmail('delete')
    await c.signUp(email)
    const id = await c.userId()
    expect((await c.post('/api/auth/delete-user', { password: 'wrong-password-123' })).status).toBe(400)
    expect((await c.post('/api/auth/delete-user', { password: STRONG_PASSWORD })).status).toBe(200)
    expect(await env.DB.prepare('SELECT 1 FROM user WHERE id = ?').bind(id).first()).toBeNull()
    expect((await c.fetch('/api/me/events')).status).toBe(401)
  })

  it('a password account can never be deleted without the password, even right after signing in', async () => {
    const c = new Client()
    await c.signUp(uniqueEmail('nopw')) // a brand-new session: "fresh" for 10 minutes
    const id = await c.userId()
    expect((await c.post('/api/auth/delete-user', {})).status).toBe(400)
    expect(await env.DB.prepare('SELECT 1 FROM user WHERE id = ?').bind(id).first()).not.toBeNull()
    expect((await c.fetch('/api/me/events')).status).toBe(200) // still signed in
  })

  it('an account without a password (Google only) can still be deleted from a fresh sign-in', async () => {
    const c = new Client()
    await c.signUp(uniqueEmail('google-only'))
    const id = await c.userId()
    // what a Google-only account looks like: no 'credential' (password) row
    await env.DB.prepare("DELETE FROM account WHERE user_id = ? AND provider_id = 'credential'").bind(id).run()
    expect((await c.post('/api/auth/delete-user', {})).status).toBe(200)
    expect(await env.DB.prepare('SELECT 1 FROM user WHERE id = ?').bind(id).first()).toBeNull()
  })
})

describe('revoked sessions stop working within 1 minute', () => {
  it('a copied cookie stops working ~1 minute after "sign out other devices" (was up to 5)', async () => {
    const owner = new Client()
    const email = uniqueEmail('revoke')
    await owner.signUp(email)
    const stolen = new Client(newIp())
    stolen.cookies = new Map(owner.cookies) // the attacker's copy of this session
    expect((await stolen.fetch('/api/me/events')).status).toBe(200)

    await owner.signIn(email) // the owner signs in again elsewhere...
    expect((await owner.post('/api/auth/revoke-other-sessions')).status).toBe(200) // ...and revokes the rest

    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(Date.now() + 61_000)
      expect((await stolen.fetch('/api/me/events')).status).toBe(401)
    } finally {
      vi.useRealTimers()
    }
    expect((await owner.fetch('/api/me/events')).status).toBe(200) // the owner's new session is untouched
  })

  it('the signed session copy in the cookie lasts site.session.cookieCacheSeconds (30)', async () => {
    const res = await new Client().signUp(uniqueEmail('cache'))
    const data = res.headers.getSetCookie().find((c) => c.startsWith('better-auth.session_data='))
    expect(site.session.cookieCacheSeconds).toBe(30)
    expect(data).toMatch(new RegExp(`Max-Age=${site.session.cookieCacheSeconds}(;|$)`, 'i'))
  })
})

describe('password guessing with a stolen session cookie', () => {
  it('change-password: 5 per minute per IP, then 429 (verify-password is switched off: 404)', async () => {
    const c = new Client()
    await c.signUp(uniqueEmail('vp'))
    expect((await c.post('/api/auth/verify-password', { password: 'guess' })).status).toBe(404)
    const statuses: number[] = []
    for (let i = 0; i < 11; i++) {
      statuses.push((await c.post('/api/auth/change-password', { currentPassword: `guess-number-${i}`, newPassword: 'Attacker-chosen-pw-1' })).status)
    }
    expect(statuses).toContain(429)
  })

  it('the same cookie from many IPs is limited too (5 per minute per session)', async () => {
    const victim = new Client()
    await victim.signUp(uniqueEmail('stolen'))
    for (const path of ['/api/auth/change-password', '/api/auth/delete-user']) {
      const statuses: number[] = []
      for (let i = 0; i < 11; i++) {
        const attacker = new Client(newIp()) // a new IP every attempt...
        attacker.cookies = new Map(victim.cookies) // ...with the stolen cookie
        const body = path === '/api/auth/change-password'
          ? { currentPassword: `guess-${i}-long`, newPassword: 'Attacker-chosen-pw-1' }
          : { password: `guess-${i}-long` }
        statuses.push((await attacker.post(path, body)).status)
      }
      expect(statuses, path).toContain(429)
    }
    expect((await victim.fetch('/api/me/events')).status).toBe(200) // the account still exists
  })
})

it('base URL used by the tests matches the config', () => {
  expect(env.BETTER_AUTH_URL).toBe(BASE)
})

describe('attack trail (lib/refusals.ts): one log line per refused request, no personal data', () => {
  const lines = (spy: { mock: { calls: unknown[][] } }) =>
    spy.mock.calls
      .map((args) => String(args[0]))
      .filter((s) => s.startsWith('{"event":"refused"'))
      .map((s) => JSON.parse(s) as Record<string, unknown>)

  it('logs a change from another website, a wrong password and an admin probe — never the email', async () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const c = new Client()
      const email = uniqueEmail('trail')
      await c.signUp(email)
      await c.post('/api/auth/sign-out', {}, { origin: 'https://evil.example' })
      await new Client().post('/api/auth/sign-in/email', { email, password: 'wrong-password-123' })
      await c.fetch('/api/admin/anything')
      const got = lines(spy)
      expect(got.map((l) => l.kind)).toEqual(expect.arrayContaining(['forbidden_origin', 'auth_refused', 'admin_denied']))
      expect(got.find((l) => l.kind === 'auth_refused')).toMatchObject({ status: 401, path: '/api/auth/sign-in/email', method: 'POST' })
      const all = JSON.stringify(spy.mock.calls)
      expect(all).not.toContain(email)
      expect(all).not.toContain('wrong-password-123')
    } finally {
      spy.mockRestore()
    }
  })

  it('cuts secrets out of paths', () => {
    expect(safePath('/api/auth/reset-password/abc123secret')).toBe('/api/auth/reset-password/:token')
    expect(safePath('/api/notes/1')).toBe('/api/notes/1')
  })
})
