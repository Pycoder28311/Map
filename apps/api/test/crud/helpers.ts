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

/** A user promoted to admin (directly in the test database), signed in again so the session has the role */
export async function newAdmin() {
  const u = await newUser('admin')
  await env.DB.prepare("UPDATE user SET role = 'admin' WHERE id = ?").bind(u.userId).run()
  const c = new Client(undefined, (r) => handle(r))
  await c.signIn(u.email, STRONG_PASSWORD)
  return Object.assign(c, { email: u.email, userId: u.userId })
}

export const anonymous = () => new Client(undefined, (r) => handle(r))

export const json = async <T = Record<string, unknown>>(res: Response) => (await res.json()) as T
export type PageOf<T> = { items: T[]; nextCursor: string | null }
