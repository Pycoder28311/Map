import { env } from 'cloudflare:test'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { messageEmail } from '../src/emails'
import { getConfig } from '../src/lib/config'
import { emailAdmins, emailUser } from '../src/lib/email'

// lib/email.ts: emails for any feature. Resend is a fake: nothing leaves this machine.

const withEmail = { ...env, RESEND_API_KEY: 're_test', EMAIL_FROM: 'Test <no-reply@example.com>', ADMIN_EMAILS: 'a1@example.com, A2@example.com' } as typeof env
let sent: { to: string; subject: string; html: string; text: string }[] = []
let work: Promise<unknown>[] = []
const ctx = (e: typeof env) => ({ env: e, waitUntil: (p: Promise<unknown>) => void work.push(p) })
const done = async () => {
  await Promise.all(work.splice(0))
}

const realFetch = globalThis.fetch
beforeEach(() => {
  sent = []
  work = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url === 'https://api.resend.com/emails') {
      sent.push(JSON.parse(String(init?.body)))
      return Response.json({ id: 'email_1' })
    }
    return realFetch(input, init)
  })
})
afterEach(() => vi.restoreAllMocks())

async function addUser(id: string, verified: boolean) {
  await env.DB.prepare('INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, 'X', `${id}@example.com`, verified ? 1 : 0, Date.now(), Date.now())
    .run()
}

const content = () => messageEmail(getConfig(withEmail), { subject: 'Hello', lines: ['<b>Ann</b> & co'] })

describe('emailUser / emailAdmins', () => {
  it('emails a user only at a proven address', async () => {
    await addUser('em-yes', true)
    await addUser('em-no', false)
    expect(emailUser(ctx(withEmail), 'em-yes', content())).toBe(true)
    expect(emailUser(ctx(withEmail), 'em-no', content())).toBe(true) // decided after the response
    expect(emailUser(ctx(withEmail), 'em-missing', content())).toBe(true)
    await done()
    expect(sent.map((m) => m.to)).toEqual(['em-yes@example.com'])
  })

  it('emails every ADMIN_EMAILS address', async () => {
    expect(emailAdmins(ctx(withEmail), content())).toBe(true)
    await done()
    expect(sent.map((m) => m.to).sort()).toEqual(['a1@example.com', 'a2@example.com'])
  })

  it('does nothing without email set up', async () => {
    await addUser('em-off', true)
    expect(emailUser(ctx(env), 'em-off', content())).toBe(false)
    expect(emailAdmins(ctx(env), content())).toBe(false)
    await done()
    expect(sent).toEqual([])
  })

  it('messageEmail escapes text from users', () => {
    const c = content()
    expect(c.html).toContain('&lt;b&gt;Ann&lt;/b&gt; &amp; co')
    expect(c.html).not.toContain('<b>Ann</b>')
    expect(c.text).toBe('<b>Ann</b> & co') // plain text: shown as is, never as HTML
  })
})
