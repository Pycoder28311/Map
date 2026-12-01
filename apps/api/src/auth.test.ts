// Inventory of Better Auth's endpoints (docs/plans/46), as in BackendFormat's test/auth-endpoints.test.ts. EVERY endpoint
// Better Auth defines is either USED below (Map's pages call it) or switched off (auth/options.ts → 404). A Better Auth
// upgrade that adds an endpoint makes this test fail: whoever upgrades decides to allow it (add it here) or switch it off.
import { site } from '@backendformat/shared'
import { describe, expect, it } from 'vitest'
import { getAuth } from './auth'
import { disabledAuthPaths, isDisabledAuthPath } from './auth/options'
import type { Bindings } from './bindings'
import worker from './index'
import { getConfig } from './lib/config'

/** Used whatever is configured. None of the admin plugin's /admin/* endpoints */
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
/** Map always has email: the password reset, and the confirmation link (EMAIL_VERIFICATION is on) */
const EMAIL = ['/request-password-reset', '/reset-password', '/reset-password/:token']
const VERIFICATION = ['/send-verification-email', '/verify-email']
/** Map: sign-in codes by email */
const EMAIL_CODES = ['/email-otp/send-verification-otp', '/sign-in/email-otp']
/** Only with Google (GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET) */
const GOOGLE = ['/sign-in/social', '/callback/:id', '/error']

const limiter = { limit: async () => ({ success: true }) }
const envFor = (google: boolean) =>
  ({
    DB: {},
    ASSETS: {},
    BUCKET: {},
    BOARDS: {},
    AUTH_STRICT: limiter,
    AUTH_EMAIL: limiter,
    API_GENERAL: limiter,
    ADMIN: limiter,
    USER_LOOKUP: limiter,
    COMMENTS: limiter,
    SOCIAL_WRITES: limiter,
    APP_NAME: 'Map',
    BETTER_AUTH_URL: 'https://map.example.com',
    BETTER_AUTH_SECRET: 'test-secret-test-secret-test-secret',
    EMAIL_FROM: 'no-reply@example.com',
    RESEND_API_KEY: 're_test',
    IMAGES_URL: 'https://images.example.com',
    WEB_ORIGINS: 'tauri://localhost',
    EMAIL_VERIFICATION: 'true',
    // Map's switches (wrangler.jsonc)
    EMAIL_CODES: 'true',
    BEARER_TOKENS: 'true',
    SECURITY_LOG: 'true',
    ...(google && { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' }),
  }) as unknown as Bindings

/** A real request path for an endpoint path (variable parts filled in) */
const sample = (path: string) => path.replace(':id', 'google').replace(':token', 'test-token')

type Endpoint = { path: string }
const endpointsOf = (env: Bindings) =>
  Object.values(getAuth(env).api as unknown as Record<string, Partial<Endpoint>>)
    .map((ep) => ep.path)
    .filter((path): path is string => typeof path === 'string')

describe('Better Auth endpoints: only the ones Map uses answer', () => {
  for (const google of [true, false]) {
    const env = envFor(google)
    const config = getConfig(env)
    const expected = [...ALWAYS, ...EMAIL, ...VERIFICATION, ...EMAIL_CODES, ...(google ? GOOGLE : [])].sort()

    it(`${google ? 'with' : 'without'} Google: exactly ${expected.length} endpoints reachable`, () => {
      const reachable = [...new Set(endpointsOf(env))].filter((p) => !isDisabledAuthPath(config, sample(p))).sort()
      expect(reachable).toEqual(expected)
    })

    it(`${google ? 'with' : 'without'} Google: every switched-off path is one Better Auth has, or a known one`, () => {
      for (const path of disabledAuthPaths(config)) expect(isDisabledAuthPath(config, path)).toBe(true)
    })
  }

  it('answers a switched-off endpoint with 404 before Better Auth reads it', async () => {
    const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} } as unknown as ExecutionContext
    for (const path of ['/api/auth/email-otp/reset-password', '/api/auth/admin/set-role', '/api/auth/change-email', '/api/auth/callback/google']) {
      const res = await worker.fetch(
        new Request(`https://map.example.com${path}`, { method: 'POST', headers: { origin: 'https://map.example.com', 'content-type': 'application/json' }, body: '{}' }),
        envFor(false),
        ctx,
      )
      expect(res.status, path).toBe(404)
      expect(await res.json()).toMatchObject({ code: 'NOT_FOUND' })
    }
  })
})

describe('Map auth settings kept', () => {
  const config = getConfig(envFor(false))

  it('sends emails from "Map <address>", as before', () => {
    expect(config.email?.from).toBe('Map <no-reply@example.com>')
  })

  it('trusts the desktop app', () => {
    expect(getAuth(envFor(false)).options.trustedOrigins).toEqual(expect.arrayContaining(['https://map.example.com', 'tauri://localhost']))
  })

  it('keeps the 8-character password and 80-character name of Map forms', () => {
    const options = getAuth(envFor(false)).options
    expect(options.emailAndPassword?.minPasswordLength).toBe(8)
    expect(site.account.nameMax).toBe(80)
  })

  it('sends a new confirmation link when an unconfirmed account tries to sign in', () => {
    expect(getAuth(envFor(false)).options.emailVerification?.sendOnSignIn).toBe(true)
  })
})
