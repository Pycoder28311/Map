// The API core (docs/plans/45): the Worker's real fetch with stand-in bindings. None of these requests reaches a
// route that reads the database: each is answered by the middleware, or by the 404 of an unknown path after it.
import { describe, expect, it } from 'vitest'
import worker from './index'
import type { Bindings } from './bindings'
import { ipKey } from './middleware/rate-limit'

const SITE = 'https://map.example.com'
const DESKTOP = 'tauri://localhost'

/** A rate limiter that allows `left` requests, then refuses */
const limiter = (left = 1000) => ({ limit: async () => ({ success: left-- > 0 }) })

function env(vars: Partial<Record<keyof Bindings, unknown>> = {}): Bindings {
  return {
    DB: {},
    ASSETS: { fetch: async () => new Response('<html><head></head><body></body></html>', { headers: { 'content-type': 'text/html' } }) },
    BUCKET: {},
    BOARDS: {},
    AUTH_STRICT: limiter(),
    AUTH_EMAIL: limiter(),
    API_GENERAL: limiter(),
    ADMIN: limiter(),
    USER_LOOKUP: limiter(),
    COMMENTS: limiter(),
    SOCIAL_WRITES: limiter(),
    APP_NAME: 'Map',
    BETTER_AUTH_URL: SITE,
    BETTER_AUTH_SECRET: 'test-secret-test-secret-test-secret',
    EMAIL_FROM: 'test@example.com',
    RESEND_API_KEY: 're_test',
    IMAGES_URL: 'https://images.example.com',
    IMAGES_FOLDER: 'map',
    WEB_ORIGINS: `${SITE},${DESKTOP}`,
    EMAIL_VERIFICATION: 'true',
    // Map's switches (wrangler.jsonc)
    EMAIL_CODES: 'true',
    BEARER_TOKENS: 'true',
    ...vars,
  } as unknown as Bindings
}

const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} } as unknown as ExecutionContext
const call = (path: string, init: RequestInit = {}, e = env()) => worker.fetch(new Request(`${SITE}${path}`, init), e, ctx)
const post = (path: string, headers: Record<string, string>, e?: Bindings) =>
  call(path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: '{}' }, e)

describe('API core', () => {
  it('answers an unknown path with the one error shape', async () => {
    const res = await call('/api/nothing-here')
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ code: 'NOT_FOUND', message: 'Route not found' })
  })

  it('adds the security headers to API answers', async () => {
    const res = await call('/api/nothing-here')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN')
  })

  describe('CSRF', () => {
    it('lets the site itself, the desktop app and requests without an Origin through', async () => {
      for (const origin of [SITE, DESKTOP]) expect((await post('/api/nothing-here', { origin })).status).toBe(404)
      expect((await post('/api/nothing-here', {})).status).toBe(404)
    })

    it('refuses a change sent from another website', async () => {
      const res = await post('/api/nothing-here', { origin: 'https://evil.example' })
      expect(res.status).toBe(403)
      expect(await res.json()).toMatchObject({ code: 'FORBIDDEN_ORIGIN' })
    })

    it('refuses a cross-site change that hides its Origin', async () => {
      expect((await post('/api/nothing-here', { 'sec-fetch-site': 'cross-site' })).status).toBe(403)
    })

    it('never blocks reading', async () => {
      expect((await call('/api/nothing-here', { headers: { origin: 'https://evil.example' } })).status).toBe(404)
    })
  })

  describe('CORS', () => {
    it('answers the desktop app with its origin and the headers it reads', async () => {
      const res = await call('/api/projects', {
        method: 'OPTIONS',
        headers: { origin: DESKTOP, 'access-control-request-method': 'PATCH' },
      })
      expect(res.headers.get('access-control-allow-origin')).toBe(DESKTOP)
      expect(res.headers.get('access-control-allow-credentials')).toBe('true')
      const real = await call('/api/nothing-here', { headers: { origin: DESKTOP } })
      expect(real.headers.get('access-control-expose-headers')).toContain('set-auth-token')
    })

    it('gives other websites nothing', async () => {
      const res = await call('/api/nothing-here', { headers: { origin: 'https://evil.example' } })
      expect(res.headers.get('access-control-allow-origin')).toBeNull()
    })
  })

  describe('maintenance (MAINTENANCE = "read-only")', () => {
    const readOnly = () => env({ MAINTENANCE: 'read-only' })

    it('refuses changes with 503', async () => {
      const res = await post('/api/projects', { origin: SITE }, readOnly())
      expect(res.status).toBe(503)
      expect(await res.json()).toMatchObject({ code: 'MAINTENANCE' })
      expect(res.headers.get('retry-after')).toBe('300')
    })

    it('still reads, and leaves sign-in to Better Auth', async () => {
      expect((await call('/api/nothing-here', {}, readOnly())).status).toBe(404)
      const signIn = await post('/api/auth/nothing-here', { origin: SITE }, readOnly())
      expect(signIn.status).not.toBe(503)
    })

    it('is off by default', async () => {
      expect((await post('/api/nothing-here', { origin: SITE })).status).toBe(404)
    })
  })

  describe('rate limits', () => {
    it('refuses with 429 and Retry-After once a limit is used up', async () => {
      const e = env({ API_GENERAL: limiter(1) })
      expect((await call('/api/nothing-here', {}, e)).status).toBe(404)
      const res = await call('/api/nothing-here', {}, e)
      expect(res.status).toBe(429)
      expect(res.headers.get('retry-after')).toBe('60')
      expect(await res.json()).toMatchObject({ code: 'TOO_MANY_REQUESTS' })
    })

    it('counts sign-in codes with the strict limit', async () => {
      const e = env({ AUTH_STRICT: limiter(0) })
      expect((await post('/api/auth/email-otp/send-verification-otp', { origin: SITE }, e)).status).toBe(429)
      expect((await post('/api/auth/sign-in/email-otp', { origin: SITE }, e)).status).toBe(429)
    })

    it('refuses a sign-in that is not JSON, or too big', async () => {
      const form = await call('/api/auth/sign-in/email', { method: 'POST', headers: { origin: SITE, 'content-type': 'text/plain' }, body: 'x' })
      expect(form.status).toBe(415)
      const big = await call('/api/auth/sign-in/email', {
        method: 'POST',
        headers: { origin: SITE, 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'x'.repeat(20_000) }),
      })
      expect(big.status).toBe(413)
    })

    it('counts one IPv6 /64 block as one client', () => {
      expect(ipKey('2001:db8:1:2:aaaa::1')).toBe(ipKey('2001:0db8:1:2:bbbb:cccc:dddd:eeee'))
      expect(ipKey('203.0.113.7')).toBe('203.0.113.7')
    })
  })

  it('answers a misconfigured deploy with 500 SERVER_MISCONFIGURED', async () => {
    const res = await call('/api/nothing-here', {}, env({ IMAGES_URL: undefined }))
    expect(res.status).toBe(500)
    expect(await res.json()).toMatchObject({ code: 'SERVER_MISCONFIGURED' })
  })

  it('serves the public config to the desktop app, and nothing secret in it', async () => {
    const res = await call('/api/public-config')
    expect(res.status).toBe(200)
    const config = await res.json()
    expect(config).toEqual({
      appName: 'Map',
      email: true,
      google: false,
      turnstileSiteKey: null,
      securityLog: false,
      emailVerification: true,
      uploads: false,
      filesUrl: null,
      emailCodes: true,
    })
    expect(JSON.stringify(config)).not.toContain('secret')
  })

  it('leaves the images route to local development', async () => {
    expect((await call('/images/map/a.jpg')).status).toBe(404)
  })
})
