import { env } from 'cloudflare:test'
import { handle } from '../fixtures/app'
import { Client, STRONG_PASSWORD } from '../helpers'

export const unique = (name: string) => `${name}-${crypto.randomUUID().slice(0, 8)}@example.com`

/** A signed-up, signed-in user talking to the test app */
export async function newUser(name = 'user') {
  const c = new Client(undefined, (r) => handle(r))
  const email = unique(name)
  const res = await c.signUp(email)
  if (res.status !== 200) throw new Error(`sign-up failed: ${res.status}`)
  const id = ((await (await c.fetch('/api/auth/get-session')).json()) as { user: { id: string } }).user.id
  return Object.assign(c, { email, userId: id })
}

/**
 * A user promoted to admin (directly in the test database) and signed in again. By default the new
 * session is then marked as a passkey sign-in (strong_auth), which is what gives admin power;
 * `{ passkey: false }` keeps the plain password session (an admin WITHOUT admin power).
 * test/passkey.test.ts covers the real passkey sign-in end to end.
 */
export async function newAdmin({ passkey = true }: { passkey?: boolean } = {}) {
  const u = await newUser('admin')
  await env.DB.prepare("UPDATE user SET role = 'admin' WHERE id = ?").bind(u.userId).run()
  const c = new Client(undefined, (r) => handle(r))
  await c.signIn(u.email, STRONG_PASSWORD)
  if (passkey) await env.DB.prepare('UPDATE session SET strong_auth = 1 WHERE user_id = ?').bind(u.userId).run()
  return Object.assign(c, { email: u.email, userId: u.userId })
}

export const anonymous = () => new Client(undefined, (r) => handle(r))

export const json = async <T = Record<string, unknown>>(res: Response) => (await res.json()) as T
export type PageOf<T> = { items: T[]; nextCursor: string | null }
