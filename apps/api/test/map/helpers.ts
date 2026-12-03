// Map's resources through the real Worker (src/index.ts), signed in as made-up people
import { env } from 'cloudflare:test'
import { Client } from '../helpers'

export const unique = (name: string) => `${name}-${crypto.randomUUID().slice(0, 8)}@example.com`

export type Person = Client & { userId: string; email: string }

/** A signed-up, signed-in person */
export async function person(name = 'Test User'): Promise<Person> {
  const c = new Client()
  const email = unique('p')
  const res = await c.signUp(email, undefined, name)
  if (res.status !== 200) throw new Error(`sign-up failed: ${res.status}`)
  const id = ((await (await c.fetch('/api/auth/get-session')).json()) as { user: { id: string } }).user.id
  return Object.assign(c, { userId: id, email })
}

export const json = async <T = Record<string, unknown>>(res: Response) => (await res.json()) as T
export type Row = Record<string, unknown> & { id: string }
export type Page = { items: Row[]; nextCursor: string | null }

/** Makes a row (201 expected) */
export async function make(p: Person, table: string, body: Record<string, unknown>): Promise<Row> {
  const res = await p.post(`/api/${table}`, body)
  if (res.status !== 201) throw new Error(`POST /api/${table}: ${res.status} ${await res.text()}`)
  return json<Row>(res)
}

export const patch = (p: Person, table: string, id: string, body: Record<string, unknown>) =>
  p.fetch(`/api/${table}/${id}`, { method: 'PATCH', json: body })
export const remove = (p: Person, table: string, id: string) => p.fetch(`/api/${table}/${id}`, { method: 'DELETE' })
export const list = async (p: Person, table: string, query = '') => json<Page>(await p.fetch(`/api/${table}${query}`))

/** A right on a row, as an accepted invitation gives it (docs/plans/40) */
export async function give(owner: Person, resource: string, rowId: string, to: Person, role: 'reader' | 'editor') {
  await env.DB.prepare('INSERT INTO object_right (id, resource, row_id, user_id, role, granted_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), resource, rowId, to.userId, role, owner.userId, Date.now())
    .run()
}
