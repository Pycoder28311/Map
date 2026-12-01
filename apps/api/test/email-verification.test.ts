import { createScheduledController, env } from 'cloudflare:test'
import { betterAuth } from 'better-auth'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authOptions } from '../src/auth/options'
import { getDb } from '../src/db'
import worker from '../src/index'
import type { AppConfig } from '../src/lib/config'
import { BASE, Client, STRONG_PASSWORD } from './helpers'

// EMAIL_VERIFICATION on: Better Auth built from the SAME options as production, with email and the
// switch on. Resend and Turnstile are fakes: nothing leaves this machine.

type SentEmail = { to: string; subject: string; text: string }
let sent: SentEmail[] = []
let background: Promise<unknown>[] = []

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
  securityLog: false,
  emailVerification: true,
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
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url === 'https://api.resend.com/emails') {
      sent.push(JSON.parse(String(init?.body)))
      return Response.json({ id: 'email_1' })
    }
    if (url.startsWith('https://challenges.cloudflare.com/turnstile/')) return Response.json({ success: true })
    return realFetch(input, init)
  })
})
afterEach(() => vi.restoreAllMocks())

const flush = async () => {
  while (background.length) await Promise.all(background.splice(0))
}
const client = () => new Client(undefined, (req) => auth.handler(req))
const captcha = { 'x-captcha-response': 'token' }
const uniqueEmail = (name: string) => `${name}-${crypto.randomUUID().slice(0, 8)}@example.com`
const signUp = (c: Client, email: string) =>
  c.post('/api/auth/sign-up/email', { email, password: STRONG_PASSWORD, name: 'Eve', callbackURL: '/welcome' }, captcha)
const linkIn = (email: SentEmail) => new URL(email.text.match(/https?:\/\/\S+/)![0])

describe('EMAIL_VERIFICATION on', () => {
  it('sign-up sends a link and gives no session; the link confirms the email and signs in', async () => {
    const c = client()
    const email = uniqueEmail('new')
    expect((await signUp(c, email)).status).toBe(200)
    await flush()
    expect(await (await c.fetch('/api/auth/get-session')).json()).toBeNull()
    expect(sent).toHaveLength(1)
    expect(sent[0]!.to).toBe(email)
    expect(sent[0]!.subject).toContain('Confirm your email')

    // not before the link is opened
    const early = await client().post('/api/auth/sign-in/email', { email, password: STRONG_PASSWORD }, captcha)
    expect(early.status).toBe(403)
    expect(((await early.json()) as { code: string }).code).toBe('EMAIL_NOT_VERIFIED')

    // the link: signed in, back on the page the sign-up asked for
    const link = linkIn(sent[0]!)
    expect(link.pathname).toBe('/api/auth/verify-email')
    const browser = client()
    const res = await browser.fetch(link.pathname + link.search)
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe('/welcome')
    const s = (await (await browser.fetch('/api/auth/get-session')).json()) as { user: { email: string; emailVerified: boolean } }
    expect(s.user).toMatchObject({ email, emailVerified: true })
    expect((await client().post('/api/auth/sign-in/email', { email, password: STRONG_PASSWORD }, captcha)).status).toBe(200)
  })

  it('a sign-up with an existing email answers the same and sends nothing', async () => {
    const email = uniqueEmail('taken')
    const first = await signUp(client(), email)
    await flush()
    sent = []
    const again = await signUp(client(), email)
    await flush()
    expect(again.status).toBe(first.status)
    expect(Object.keys((await again.json()) as object).sort()).toEqual(Object.keys((await first.json()) as object).sort())
    expect(sent).toEqual([]) // nothing tells the owner's inbox or the visitor that the email exists
  })

  it('"send the link again" needs Turnstile and sends one new link', async () => {
    const email = uniqueEmail('again')
    await signUp(client(), email)
    await flush()
    sent = []
    expect((await client().post('/api/auth/send-verification-email', { email })).status).toBe(400) // no token
    expect((await client().post('/api/auth/send-verification-email', { email, callbackURL: '/' }, captcha)).status).toBe(200)
    await flush()
    expect(sent.map((m) => m.to)).toEqual([email])
  })
})

describe('daily clean-up (src/index.ts → scheduled)', () => {
  const day = 24 * 60 * 60 * 1000
  const on = { ...env, EMAIL_VERIFICATION: 'true', RESEND_API_KEY: 're_test', EMAIL_FROM: 'Test <no-reply@example.com>' } as typeof env
  async function addUser(id: string, { verified, ageDays, session }: { verified: boolean; ageDays: number; session: boolean }) {
    const created = Date.now() - ageDays * day
    await env.DB.prepare('INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(id, 'X', `${id}@example.com`, verified ? 1 : 0, created, created)
      .run()
    if (session) {
      await env.DB.prepare('INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(`s-${id}`, created + day, `t-${id}`, created, created, id)
        .run()
    }
  }
  const exists = async (id: string) => (await env.DB.prepare('SELECT 1 FROM user WHERE id = ?').bind(id).first()) !== null

  it('deletes only never-confirmed, never-used accounts older than site.account.deleteUnverifiedAfterDays', async () => {
    await addUser('cu-old', { verified: false, ageDays: 8, session: false })
    await addUser('cu-used', { verified: false, ageDays: 8, session: true }) // made before the switch, and used
    await addUser('cu-verified', { verified: true, ageDays: 8, session: false })
    await addUser('cu-new', { verified: false, ageDays: 1, session: false })

    await worker.scheduled(createScheduledController(), env) // switch off: nothing happens
    expect(await exists('cu-old')).toBe(true)

    await worker.scheduled(createScheduledController(), on)
    expect(await exists('cu-old')).toBe(false)
    expect(await exists('cu-used')).toBe(true)
    expect(await exists('cu-verified')).toBe(true)
    expect(await exists('cu-new')).toBe(true)
  })
})
