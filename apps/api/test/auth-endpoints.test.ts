// Inventory of Better Auth's endpoints. EVERY endpoint Better Auth defines is either in USED below
// (the website calls it) or switched off (auth/options.ts → 404). A Better Auth upgrade that adds an
// endpoint makes this test fail: whoever upgrades decides to allow it (add it here) or switch it off.
import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import worker from '../src/index'
import { getAuth } from '../src/auth'
import { disabledAuthPaths, isDisabledAuthPath } from '../src/auth/options'
import { getConfig } from '../src/lib/config'
import { Client } from './helpers'

/** Used whatever is configured (17). None of the admin plugin's /admin/* endpoints */
const ALWAYS = [
  '/sign-up/email',
  '/sign-in/email',
  '/sign-out',
  '/passkey/generate-register-options',
  '/passkey/verify-registration',
  '/passkey/generate-authenticate-options',
  '/passkey/verify-authentication',
  '/passkey/list-user-passkeys',
  '/passkey/delete-passkey',
  '/get-session',
  '/list-sessions',
  '/revoke-session',
  '/revoke-other-sessions',
  '/update-user',
  '/change-password',
  '/delete-user',
  '/list-accounts',
]
/** Only with email (RESEND_API_KEY + EMAIL_FROM): the password reset (3) */
const EMAIL = ['/request-password-reset', '/reset-password', '/reset-password/:token']
/** Only with EMAIL_VERIFICATION on (needs email): the confirmation link and "send it again" (2) */
const VERIFICATION = ['/send-verification-email', '/verify-email']
/** Only with Google (GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET) (3) */
const GOOGLE = ['/sign-in/social', '/callback/:id', '/error']
/** Only with EMAIL_CODES on (needs email): sending a sign-in code, and signing in with it (2) */
const CODES = ['/email-otp/send-verification-otp', '/sign-in/email-otp']

const combos = [
  { name: 'email + Google', email: true, google: true, verification: false, count: 23 },
  { name: 'email + Google + email verification', email: true, google: true, verification: true, count: 25 },
  { name: 'email only', email: true, google: false, verification: false, count: 20 },
  { name: 'Google only', email: false, google: true, verification: false, count: 20 },
  { name: 'neither', email: false, google: false, verification: false, count: 17 },
  // EMAIL_CODES: its 2 endpoints, and none of the emailOTP plugin's others (they answer 404)
  { name: 'email + sign-in codes', email: true, google: false, verification: false, codes: true, count: 22 },
]

type Combo = (typeof combos)[number]
const envFor = (c: Combo) =>
  ({
    ...env,
    ...(c.email && { RESEND_API_KEY: 're_test', EMAIL_FROM: 'Test <no-reply@example.com>' }),
    ...(c.google && { GOOGLE_CLIENT_ID: 'test-client-id', GOOGLE_CLIENT_SECRET: 'test-client-secret' }),
    ...(c.verification && { EMAIL_VERIFICATION: 'true' }),
    ...('codes' in c && c.codes && { EMAIL_CODES: 'true' }),
  }) as typeof env

/** A real request path for an endpoint path (variable parts filled in) */
const sample = (path: string) => path.replace(':id', 'google').replace(':token', 'test-token')

type Endpoint = { path: string; options: { method: string | string[] } }
/** Every HTTP endpoint (entries without a path are server-only helpers: not reachable) */
const endpointsOf = (e: typeof env) =>
  Object.values(getAuth(e).api as unknown as Record<string, Partial<Endpoint>>).filter(
    (ep): ep is Endpoint => typeof ep.path === 'string',
  )

describe('Better Auth endpoints: only the used ones answer', () => {
  for (const combo of combos) {
    const e = envFor(combo)
    const config = getConfig(e)
    const expected = [
      ...ALWAYS,
      ...(combo.email ? EMAIL : []),
      ...(combo.verification ? VERIFICATION : []),
      ...(combo.google ? GOOGLE : []),
      ...('codes' in combo && combo.codes ? CODES : []),
    ].sort()

    it(`${combo.name}: exactly ${combo.count} endpoints reachable`, () => {
      const reachable = endpointsOf(e)
        .map((ep) => ep.path)
        .filter((p) => !isDisabledAuthPath(config, sample(p)))
        .sort()
      expect(reachable).toEqual(expected)
      expect(reachable).toHaveLength(combo.count)
      // Better Auth's own disabledPaths gets the same exact paths (second layer)
      for (const p of disabledAuthPaths(config)) expect(isDisabledAuthPath(config, p)).toBe(true)
    })

    it(`${combo.name}: switched-off endpoints answer 404 through the real app; used ones don't`, async () => {
      const handler = async (req: Request) => {
        const ctx = createExecutionContext()
        const res = await worker.fetch(req, e, ctx)
        await waitOnExecutionContext(ctx)
        return res
      }
      const extra = ['/callback/github', '/callback/google/', '/reset-password/abc/'] // other ids, trailing slash
      for (const ep of [...endpointsOf(e), ...extra.map((path) => ({ path, options: { method: 'GET' } }))]) {
        const method = Array.isArray(ep.options.method) ? ep.options.method[0]! : ep.options.method
        const path = sample(ep.path)
        const c = new Client(undefined, handler) // a new IP each time: no rate limit in the way
        const res = await c.fetch(`/api/auth${path}`, { method, ...(method === 'POST' && { json: {} }) })
        const used = expected.includes(ep.path)
        expect({ path, status: res.status === 404 ? 404 : 'answered' }).toEqual({ path, status: used ? 'answered' : 404 })
        // (an extra path with a trailing slash may pass the check and get Better Auth's own 404)
        if (!used && !extra.includes(ep.path)) expect(await res.json()).toEqual({ code: 'NOT_FOUND', message: 'Not found.' })
      }
    })
  }

  it('/callback/<other> is off even with Google; only /callback/google is on', () => {
    const config = getConfig(envFor(combos[0]!))
    expect(isDisabledAuthPath(config, '/callback/google')).toBe(false)
    expect(isDisabledAuthPath(config, '/callback/google/')).toBe(false)
    expect(isDisabledAuthPath(config, '/callback/github')).toBe(true)
    expect(isDisabledAuthPath(config, '/callback/google/extra')).toBe(true)
  })
})
