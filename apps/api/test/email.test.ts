import { env } from 'cloudflare:test'
import { betterAuth } from 'better-auth'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authOptions } from '../src/auth/options'
import { getDb } from '../src/db'
import type { AppConfig } from '../src/lib/config'
import { BASE, Client, STRONG_PASSWORD } from './helpers'

// Better Auth built from the SAME options as production, with email + Turnstile switched on.
// Resend and Turnstile are replaced by fakes: nothing leaves this machine.
// Rule under test: the password-reset link is the ONLY email the site ever sends.

type SentEmail = { from: string; to: string; subject: string; text: string; html: string }
let sent: SentEmail[] = []
let turnstileAnswer = true
let background: Promise<unknown>[] = []
let resendGate: Promise<void> | null = null // when set, the fake Resend waits for it (a slow provider)

const config: AppConfig = {
  appName: 'TestApp',
  baseURL: BASE,
  origin: BASE,
  isDev: true,
  email: { from: 'TestApp <no-reply@example.com>', apiKey: 're_test' },
  google: null,
  turnstile: { siteKey: 'site', secretKey: 'secret' },
  adminEmails: ['chief@example.com'],
  breachCheck: false,
  securityLog: true,
  emailVerification: false,
  uploads: false,
  filesUrl: null,
  emailCodes: false,
  webOrigins: [],
  bearerTokens: false,
  purge: null,
}

const auth = betterAuth({
  ...authOptions({ config, db: getDb(env), background: (p) => void background.push(p) }),
  secret: env.BETTER_AUTH_SECRET,
})

const realFetch = globalThis.fetch
beforeEach(() => {
  sent = []
  background = []
  turnstileAnswer = true
  resendGate = null
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url === 'https://api.resend.com/emails') {
      sent.push(JSON.parse(String(init?.body)))
      if (resendGate) await resendGate
      return Response.json({ id: 'email_1' })
    }
    if (url.startsWith('https://challenges.cloudflare.com/turnstile/')) {
      return Response.json({ success: turnstileAnswer })
    }
    return realFetch(input, init)
  })
})
afterEach(() => vi.restoreAllMocks())

/** Runs the queued background work (emails, logs), like Cloudflare does after the response */
const flush = async () => {
  while (background.length) await Promise.all(background.splice(0))
}

const client = () => new Client(undefined, (req) => auth.handler(req))
const captcha = { 'x-captcha-response': 'token' }
const uniqueEmail = (name: string) => `${name}-${crypto.randomUUID().slice(0, 8)}@example.com`
const linkIn = (email: SentEmail) => email.text.match(/https?:\/\/\S+/)![0]
const signUp = (c: Client, email: string, password = STRONG_PASSWORD) =>
  c.post('/api/auth/sign-up/email', { email, password, name: 'Eve' }, captcha)
const session = async (c: Client) => (await c.fetch('/api/auth/get-session')).json() as Promise<{ user: { emailVerified: boolean; role: string } } | null>

/** Requests a reset link for `email` and returns the token from the emailed link */
async function resetToken(email: string) {
  await client().post('/api/auth/request-password-reset', { email, redirectTo: '/auth/reset-password' }, captcha)
  await flush()
  return new URL(linkIn(sent.at(-1)!)).pathname.split('/').at(-1)!
}

describe('Turnstile', () => {
  it('rejects sign-up without a token or with a failed check', async () => {
    const c = client()
    const body = { email: uniqueEmail('bot'), password: STRONG_PASSWORD, name: 'Bot' }
    expect((await c.post('/api/auth/sign-up/email', body)).status).toBe(400)
    turnstileAnswer = false
    expect((await c.post('/api/auth/sign-up/email', body, captcha)).status).toBeGreaterThanOrEqual(400)
    turnstileAnswer = true
    expect((await c.post('/api/auth/sign-up/email', body, captcha)).status).toBe(200)
  })
})

describe('Turnstile on passkey sign-in', () => {
  it('a passkey challenge (stored in D1) is only given to a visitor with a solved Turnstile', async () => {
    const c = client()
    expect((await c.fetch('/api/auth/passkey/generate-authenticate-options')).status).toBe(400)
    turnstileAnswer = false
    expect((await c.fetch('/api/auth/passkey/generate-authenticate-options', { headers: captcha })).status).toBeGreaterThanOrEqual(400)
    turnstileAnswer = true
    expect((await c.fetch('/api/auth/passkey/generate-authenticate-options', { headers: captcha })).status).toBe(200)
  })
})

describe('sign-up and sign-in send no email', () => {
  it('sign-up signs in right away, with no confirmation email', async () => {
    const c = client()
    expect((await signUp(c, uniqueEmail('now'))).status).toBe(200)
    await flush()
    expect(sent).toEqual([])
    expect(await session(c)).not.toBeNull()
  })

  it('sign-in (right or wrong password) sends no email', async () => {
    const email = uniqueEmail('quiet')
    await signUp(client(), email)
    expect((await client().post('/api/auth/sign-in/email', { email, password: 'wrong-password-123' }, captcha)).status).toBe(401)
    expect((await client().post('/api/auth/sign-in/email', { email, password: STRONG_PASSWORD }, captcha)).status).toBe(200)
    await flush()
    expect(sent).toEqual([])
  })

  it('confirmation links, email codes, change-email and delete-by-email do not exist', async () => {
    const c = client()
    await signUp(c, uniqueEmail('gone'))
    for (const path of [
      '/api/auth/send-verification-email',
      '/api/auth/change-email',
      '/api/auth/email-otp/send-verification-otp',
      '/api/auth/sign-in/email-otp',
      '/api/auth/email-otp/request-password-reset',
      '/api/auth/email-otp/reset-password',
      '/api/auth/forget-password/email-otp',
    ]) {
      expect((await c.post(path, { email: 'x@example.com', newEmail: 'y@example.com', type: 'sign-in', otp: '123456' })).status, path).toBe(404)
    }
    expect((await c.fetch('/api/auth/verify-email?token=x')).status).toBe(404)
    expect((await c.fetch('/api/auth/delete-user/callback?token=x')).status).toBe(404)
    await flush()
    expect(sent).toEqual([])
  })
})

describe('password reset: the only email', () => {
  it("answers the same for unknown emails, only emails real accounts, and doesn't wait for the provider", async () => {
    const email = uniqueEmail('reset')
    await signUp(client(), email)
    let release!: () => void
    resendGate = new Promise((r) => (release = r)) // the email provider "hangs"
    const known = await client().post('/api/auth/request-password-reset', { email, redirectTo: '/auth/reset-password' }, captcha)
    const unknown = await client().post('/api/auth/request-password-reset', { email: uniqueEmail('nobody'), redirectTo: '/auth/reset-password' }, captcha)
    expect(known.status).toBe(200)
    expect(known.status).toBe(unknown.status)
    expect(await known.json()).toEqual(await unknown.json())
    release()
    await flush()
    expect(sent.map((e) => e.to)).toEqual([email])
    expect(sent[0]!.subject).toBe('Reset your TestApp password')
    expect(sent[0]!.html).toContain('Choose a new password')
  })

  it('the link works once, signs out every device, and confirms the email', async () => {
    const email = uniqueEmail('reset2')
    const device = client()
    await signUp(device, email)
    expect((await session(device))!.user.emailVerified).toBe(false)

    const token = await resetToken(email)
    const newPassword = 'Brand#New7Password'
    expect((await client().post('/api/auth/reset-password', { token, newPassword })).status).toBe(200)
    expect((await client().post('/api/auth/reset-password', { token, newPassword: 'Other#New7Password' })).status).toBe(400)
    await flush()

    // every device signed out (asked from the database, past the 5-minute cookie cache)
    const sessions = await env.DB.prepare('SELECT COUNT(*) AS n FROM session s JOIN user u ON u.id = s.user_id WHERE u.email = ?')
      .bind(email)
      .first<{ n: number }>()
    expect(sessions!.n).toBe(0)

    const c = client()
    expect((await c.post('/api/auth/sign-in/email', { email, password: newPassword }, captcha)).status).toBe(200)
    expect((await session(c))!.user.emailVerified).toBe(true) // opening the emailed link proved the inbox
  })

  it('ADMIN_EMAILS: admin only after the reset link proved the inbox', async () => {
    const c = client()
    await signUp(c, 'chief@example.com')
    expect((await session(c))!.user.role).toBe('user') // unproven: anyone could have typed this address

    const token = await resetToken('chief@example.com')
    expect((await client().post('/api/auth/reset-password', { token, newPassword: 'Chief#New7Password' })).status).toBe(200)
    await flush()
    await client().post('/api/auth/sign-in/email', { email: 'chief@example.com', password: 'Chief#New7Password' }, captcha)
    await flush()
    const row = await env.DB.prepare("SELECT role FROM user WHERE email = 'chief@example.com'").first<{ role: string }>()
    expect(row!.role).toBe('admin')
  })
})

describe('deleting the account', () => {
  it('needs the password and happens right away, with no email', async () => {
    const email = uniqueEmail('del')
    const c = client()
    await signUp(c, email)
    expect((await c.post('/api/auth/delete-user', { password: 'wrong-password-123' })).status).toBe(400)
    expect((await c.post('/api/auth/delete-user', { password: STRONG_PASSWORD })).status).toBe(200)
    await flush()
    expect(sent).toEqual([])
    expect(await env.DB.prepare('SELECT 1 FROM user WHERE email = ?').bind(email).first()).toBeNull()
  })
})
