// The three switches for sites with a native app (off by default; apps/api/README.md):
//   WEB_ORIGINS   other origins trusted by CORS, CSRF and Better Auth
//   BEARER_TOKENS sessions as tokens (Authorization: Bearer) instead of cookies
//   EMAIL_CODES   sign-in with a 6-digit code by email (existing accounts only)
import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import worker from '../src/index'
import { STRONG_PASSWORD } from './helpers'

const SITE = 'http://localhost:8787'
const APP = 'tauri://localhost'

async function call(path: string, init: RequestInit = {}, vars: Record<string, string> = {}) {
  const ctx = createExecutionContext()
  const res = await worker.fetch(new Request(`${SITE}${path}`, init), { ...env, ...vars } as typeof env, ctx)
  await waitOnExecutionContext(ctx)
  return res
}
const post = (path: string, origin: string, body: unknown, vars: Record<string, string> = {}, headers: Record<string, string> = {}) =>
  call(path, { method: 'POST', headers: { origin, 'content-type': 'application/json', 'cf-connecting-ip': crypto.randomUUID(), ...headers }, body: JSON.stringify(body) }, vars)

describe('WEB_ORIGINS', () => {
  const on = { WEB_ORIGINS: `${APP}, http://127.0.0.1:5173/` }

  it('off (default): no CORS at all, and another origin is refused', async () => {
    const pre = await call('/api/me/events', { method: 'OPTIONS', headers: { origin: APP, 'access-control-request-method': 'POST' } })
    expect(pre.headers.get('access-control-allow-origin')).toBeNull()
    expect((await post('/api/nothing', APP, {})).status).toBe(403)
  })

  it('on: the listed origins get CORS and pass CSRF; others still do not', async () => {
    const pre = await call('/api/me/events', { method: 'OPTIONS', headers: { origin: APP, 'access-control-request-method': 'POST' } }, on)
    expect(pre.headers.get('access-control-allow-origin')).toBe(APP)
    expect(pre.headers.get('access-control-allow-credentials')).toBe('true')
    // past CSRF: the unknown path's 404, not a 403 (also with Sec-Fetch-Site: cross-site, and a trailing slash in the list)
    expect((await post('/api/nothing', APP, {}, on, { 'sec-fetch-site': 'cross-site' })).status).toBe(404)
    expect((await post('/api/nothing', 'http://127.0.0.1:5173', {}, on)).status).toBe(404)
    const evil = await post('/api/nothing', 'https://evil.example', {}, on)
    expect(evil.status).toBe(403)
    expect(evil.headers.get('access-control-allow-origin')).toBeNull()
  })

  it('refuses a malformed list (the deploy says so instead of trusting the wrong thing)', async () => {
    expect((await call('/api/me/events', {}, { WEB_ORIGINS: 'not an origin' })).status).toBe(500)
  })
})

describe('BEARER_TOKENS', () => {
  const on = { WEB_ORIGINS: APP, BEARER_TOKENS: 'true' }
  const signUp = async (vars: Record<string, string>) => {
    const email = `app-${crypto.randomUUID().slice(0, 8)}@example.com`
    return post('/api/auth/sign-up/email', APP, { email, password: STRONG_PASSWORD, name: 'App' }, vars)
  }

  it('on: sign-in answers carry a token the app may read, and the token is the session', async () => {
    const res = await signUp(on)
    expect(res.status).toBe(200)
    const token = res.headers.get('set-auth-token')
    expect(token).toBeTruthy()
    expect(res.headers.get('access-control-expose-headers')).toContain('set-auth-token')
    const session = await call('/api/auth/get-session', { headers: { authorization: `Bearer ${token}`, origin: APP } }, on)
    expect(((await session.json()) as { user: { name: string } } | null)?.user.name).toBe('App')
  })

  it('off (default): no token, and a token is not a session', async () => {
    const res = await signUp({ WEB_ORIGINS: APP })
    expect(res.status).toBe(200)
    expect(res.headers.get('set-auth-token')).toBeNull()
    const session = await call('/api/auth/get-session', { headers: { authorization: 'Bearer anything' } })
    expect(await session.json()).toBeNull()
  })
})

describe('EMAIL_CODES', () => {
  const email = { RESEND_API_KEY: 're_test', EMAIL_FROM: 'Test <no-reply@example.com>' }

  it('needs email set up: otherwise the deploy is misconfigured', async () => {
    const res = await call('/api/me/events', {}, { EMAIL_CODES: 'true' })
    expect(res.status).toBe(500)
    expect(await res.json()).toMatchObject({ code: 'SERVER_MISCONFIGURED' })
  })

  it('on: a code is sent, a wrong one is refused; never a new account', async () => {
    const on = { ...email, EMAIL_CODES: 'true' }
    const sent = await post('/api/auth/email-otp/send-verification-otp', SITE, { email: 'nobody@example.com', type: 'sign-in' }, on)
    expect(sent.status).toBe(200) // the same answer whether the account exists or not
    const wrong = await post('/api/auth/sign-in/email-otp', SITE, { email: 'nobody@example.com', otp: '000000' }, on)
    expect(wrong.status).toBeGreaterThanOrEqual(400)
    expect(wrong.headers.get('set-cookie') ?? '').not.toContain('session_token=')
  })

  it('off (default): the endpoints do not exist', async () => {
    expect((await post('/api/auth/email-otp/send-verification-otp', SITE, { email: 'a@example.com', type: 'sign-in' }, email)).status).toBe(404)
  })
})
