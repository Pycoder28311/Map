import { env } from 'cloudflare:test'
import { betterAuth } from 'better-auth'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authOptions } from '../src/auth/options'
import { getDb } from '../src/db'
import type { AppConfig } from '../src/lib/config'
import { BASE, Client, STRONG_PASSWORD } from './helpers'

// Better Auth built from the SAME options as production, with email + Turnstile switched on.
// Resend and Turnstile are replaced by fakes: nothing leaves this machine.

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
  adminEmails: [],
  breachCheck: false,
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

async function signUpVerified(c: Client, email: string) {
  await c.post('/api/auth/sign-up/email', { email, password: STRONG_PASSWORD, name: 'Eve' }, captcha)
  await flush()
  const link = new URL(linkIn(sent.pop()!))
  await c.fetch(link.pathname + link.search)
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

describe('email verification', () => {
  it('sign-in is refused until the email is confirmed; the link confirms and signs in', async () => {
    const c = client()
    const email = uniqueEmail('verify')
    let release!: () => void
    resendGate = new Promise((r) => (release = r)) // the email provider "hangs"
    // the answer doesn't wait for the email (no slow sign-up, no timing hint that an account exists)
    expect((await c.post('/api/auth/sign-up/email', { email, password: STRONG_PASSWORD, name: 'V' }, captcha)).status).toBe(200)
    expect((await c.fetch('/api/auth/get-session').then((r) => r.json()))).toBeNull() // no session yet
    release()
    await flush()
    expect(sent).toHaveLength(1)
    expect(sent[0]!.to).toBe(email)
    expect(sent[0]!.subject).toBe('Confirm your TestApp email')
    expect(sent[0]!.html).toContain('Confirm email')

    const early = await c.post('/api/auth/sign-in/email', { email, password: STRONG_PASSWORD }, captcha)
    expect(early.status).toBe(403)
    expect(((await early.json()) as { code: string }).code).toBe('EMAIL_NOT_VERIFIED')

    const link = new URL(linkIn(sent.at(-1)!))
    const res = await c.fetch(link.pathname + link.search)
    expect(res.status).toBe(302)
    const session = (await (await c.fetch('/api/auth/get-session')).json()) as { user: { emailVerified: boolean } }
    expect(session.user.emailVerified).toBe(true)
  })
})

describe('password reset', () => {
  it('answers the same for unknown emails and only emails real accounts', async () => {
    const email = uniqueEmail('reset')
    await signUpVerified(client(), email)
    sent = []
    const known = await client().post('/api/auth/request-password-reset', { email, redirectTo: '/reset-password' }, captcha)
    const unknown = await client().post('/api/auth/request-password-reset', { email: uniqueEmail('nobody'), redirectTo: '/reset-password' }, captcha)
    expect(known.status).toBe(unknown.status)
    expect(await known.json()).toEqual(await unknown.json())
    await flush()
    expect(sent.map((e) => e.to)).toEqual([email])
  })

  it('the link works once and signs out every device', async () => {
    const email = uniqueEmail('reset2')
    const device = client()
    await signUpVerified(device, email)
    expect((await device.fetch('/api/auth/get-session').then((r) => r.json()))).not.toBeNull()

    await client().post('/api/auth/request-password-reset', { email, redirectTo: '/reset-password' }, captcha)
    await flush()
    const token = new URL(linkIn(sent.at(-1)!)).pathname.split('/').at(-1)!

    const newPassword = 'Brand#New7Password'
    expect((await client().post('/api/auth/reset-password', { token, newPassword })).status).toBe(200)
    expect((await client().post('/api/auth/reset-password', { token, newPassword: 'Other#New7Password' })).status).toBe(400)

    // the old device's session is gone (bypass the 5-minute cookie cache by asking the database)
    const sessions = await env.DB.prepare('SELECT COUNT(*) AS n FROM session s JOIN user u ON u.id = s.user_id WHERE u.email = ?')
      .bind(email)
      .first<{ n: number }>()
    expect(sessions!.n).toBe(0)
    expect((await client().post('/api/auth/sign-in/email', { email, password: newPassword }, captcha)).status).toBe(200)
  })
})

describe('sign-in with an email code', () => {
  it('existing accounts only, 3 wrong tries invalidate the code, a correct code signs in', async () => {
    const email = uniqueEmail('code')
    await signUpVerified(client(), email)

    sent = []
    await client().post('/api/auth/email-otp/send-verification-otp', { email: uniqueEmail('stranger'), type: 'sign-in' }, captcha)
    await flush()
    expect(sent).toHaveLength(0) // no account: no email, and no account created

    const c = client()
    await c.post('/api/auth/email-otp/send-verification-otp', { email, type: 'sign-in' }, captcha)
    await flush()
    const code = sent.at(-1)!.subject.match(/(\d{6})$/)![1]!
    const wrong = code === '000000' ? '111111' : '000000'
    for (let i = 0; i < 3; i++) expect((await c.post('/api/auth/sign-in/email-otp', { email, otp: wrong })).status).toBe(400)
    expect((await c.post('/api/auth/sign-in/email-otp', { email, otp: code })).status).not.toBe(200) // used up

    await c.post('/api/auth/email-otp/send-verification-otp', { email, type: 'sign-in' }, captcha)
    await flush()
    const fresh = sent.at(-1)!.subject.match(/(\d{6})$/)![1]!
    expect((await c.post('/api/auth/sign-in/email-otp', { email, otp: fresh })).status).toBe(200)
  })

  it('stores codes hashed, never in plain text', async () => {
    const email = uniqueEmail('hashed')
    await signUpVerified(client(), email)
    await client().post('/api/auth/email-otp/send-verification-otp', { email, type: 'sign-in' }, captcha)
    await flush()
    const code = sent.at(-1)!.subject.match(/(\d{6})$/)![1]!
    const rows = (await env.DB.prepare('SELECT value FROM verification').all<{ value: string }>()).results
    expect(rows.some((r) => r.value.includes(code))).toBe(false)
  })
})

describe('unused email-code features are switched off (found by attacking the API)', () => {
  it('reset-password and verify-email by code do not exist', async () => {
    const c = client()
    const email = uniqueEmail('nocode')
    for (const path of [
      '/api/auth/email-otp/request-password-reset',
      '/api/auth/forget-password/email-otp',
      '/api/auth/email-otp/reset-password',
      '/api/auth/email-otp/verify-email',
      '/api/auth/email-otp/check-verification-otp',
    ]) {
      expect((await c.post(path, { email, otp: '123456', password: 'Hacked#Pass1234', type: 'forget-password' })).status, path).toBe(404)
    }
  })

  it('only sign-in codes can be requested, and no other code is ever stored', async () => {
    const email = uniqueEmail('types')
    await signUpVerified(client(), email)
    for (const type of ['forget-password', 'email-verification', 'change-email']) {
      const res = await client().post('/api/auth/email-otp/send-verification-otp', { email, type }, captcha)
      expect(res.status, type).toBe(400)
    }
    const rows = (
      await env.DB.prepare("SELECT identifier FROM verification WHERE identifier LIKE '%' || ? AND identifier NOT LIKE 'sign-in-otp-%'")
        .bind(email)
        .all<{ identifier: string }>()
    ).results
    expect(rows).toEqual([])
  })
})

describe('changing the email', () => {
  it('the CURRENT address must approve it', async () => {
    const email = uniqueEmail('old')
    const c = client()
    await signUpVerified(c, email)
    sent = []
    expect((await c.post('/api/auth/change-email', { newEmail: uniqueEmail('new') })).status).toBe(200)
    await flush()
    expect(sent).toHaveLength(1)
    expect(sent[0]!.to).toBe(email)
    expect(sent[0]!.subject).toContain('Confirm changing')
  })
})

describe('deleting the account', () => {
  it('with email on, deletion waits for the emailed confirmation', async () => {
    const email = uniqueEmail('del')
    const c = client()
    await signUpVerified(c, email)
    sent = []
    expect((await c.post('/api/auth/delete-user', { password: STRONG_PASSWORD })).status).toBe(200)
    await flush()
    expect(sent[0]!.to).toBe(email)
    expect(await env.DB.prepare('SELECT 1 FROM user WHERE email = ?').bind(email).first()).not.toBeNull()
  })
})
