// D1 rows read / written by every kind of CRUD request, with the test-only example tables
// (fixtures/) behind the same middleware, Better Auth and admin router as src/index.ts: session
// check, access rules, the query, relations, background writes (security log) — everything.
// `npm test` prints the table; docs/request-costs.md keeps a copy.
import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { measuredD1, type QueryCost } from '../src/lib/crud/stats'
import { routes } from './fixtures/app'
import { Client, STRONG_PASSWORD } from './helpers'

let costs: QueryCost[] = []
const measuredEnv = { ...env, DB: measuredD1(env.DB, (q) => costs.push(q)) } as typeof env
const handler = async (req: Request) => {
  const ctx = createExecutionContext()
  const res = await routes.fetch(req, measuredEnv, ctx)
  await waitOnExecutionContext(ctx) // background work (security log) counts too
  return res
}

type Row = { id: string }
const rows: string[] = []
const json = async <T,>(res: Response) => (await res.clone().json()) as T

/** Measures one request; `cold` = the 60 s session cookie copy has expired (the session is read from D1) */
async function measure(c: Client, label: string, path: string, init: Parameters<Client['fetch']>[1] = {}, cold = false) {
  if (cold) for (const k of [...c.cookies.keys()]) if (k.includes('session_data')) c.cookies.delete(k)
  costs = []
  const res = await c.fetch(path, init)
  const read = costs.reduce((s, q) => s + q.read, 0)
  const written = costs.reduce((s, q) => s + q.written, 0)
  rows.push(`| ${label} | ${res.status} | ${read} | ${written} | ${costs.length} |`)
  return { res, read, written }
}

const send = (method: string, body?: unknown) => ({ method, json: body })

describe('rows read / written per request (example tables)', () => {
  it('measures every request', async () => {
    const u = new Client(undefined, handler)
    const email = `cost-${crypto.randomUUID().slice(0, 8)}@example.com`
    expect((await u.signUp(email)).status).toBe(200)

    // a lived-in database: this user has 30 notes, 3 projects, 5 tags; other users have rows too
    const other = new Client(undefined, handler)
    await other.signUp(`cost-other-${crypto.randomUUID().slice(0, 8)}@example.com`)
    for (let i = 0; i < 20; i++) await other.fetch('/api/notes', send('POST', { title: `other ${i}` }))
    const projects: string[] = []
    for (let i = 0; i < 3; i++) projects.push((await json<Row>(await u.fetch('/api/projects', send('POST', { name: `P${i}` })))).id)
    const tags: string[] = []
    for (let i = 0; i < 5; i++) tags.push((await json<Row>(await u.fetch('/api/tags', send('POST', { name: `t${i}` })))).id)
    for (let i = 0; i < 30; i++) await u.fetch('/api/notes', send('POST', { title: `note ${i}`, projectId: projects[i % 3], tagIds: [tags[i % 5]] }))

    rows.push('| **Signed-in user** (session from the 60 s cookie copy) | | | | |')
    await measure(u, 'GET /api/notes (first page, 20)', '/api/notes')
    const page = await measure(u, 'GET /api/notes?include=project,tags', '/api/notes?include=project,tags')
    const cursor = (await json<{ nextCursor: string }>(page.res)).nextCursor
    const next = await measure(u, 'GET /api/notes?cursor=… (next page)', `/api/notes?cursor=${cursor}`)
    // regression checks: a later page costs about one page (row-value cursor, pagination.ts), and
    // tags cost a few rows per note on the page, not every link of every tag (relations.ts)
    expect(next.read).toBeLessThanOrEqual(10 + 2)
    expect(page.read).toBeLessThanOrEqual(21 + 6 + 4 * 20)
    await measure(u, `GET /api/notes?projectId=… (filter)`, `/api/notes?projectId=${projects[0]}`)
    await measure(u, 'GET /api/notes?pinned=false (filter)', '/api/notes?pinned=false')
    await measure(u, 'GET /api/notes?sort=title', '/api/notes?sort=title')
    const created = await measure(u, 'POST /api/notes (title only)', '/api/notes', send('POST', { title: 'cost' }))
    const id = (await json<Row>(created.res)).id
    await measure(u, 'POST /api/notes (+ project, 2 tags)', '/api/notes', send('POST', { title: 'full', projectId: projects[0], tagIds: [tags[0], tags[1]] }))
    await measure(u, 'GET /api/notes/:id', `/api/notes/${id}`)
    await measure(u, 'GET /api/notes/:id?include=project,tags', `/api/notes/${id}?include=project,tags`)
    await measure(u, 'PATCH /api/notes/:id (nothing changed)', `/api/notes/${id}`, send('PATCH', { title: 'cost' }))
    await measure(u, 'PATCH /api/notes/:id (pinned)', `/api/notes/${id}`, send('PATCH', { pinned: true }))
    await measure(u, 'PATCH /api/notes/:id (title)', `/api/notes/${id}`, send('PATCH', { title: 'cost 2' }))
    await measure(u, 'PATCH /api/notes/:id (2 tags added)', `/api/notes/${id}`, send('PATCH', { tagIds: [tags[2], tags[3]] }))
    await measure(u, 'DELETE /api/notes/:id (with 2 tag links)', `/api/notes/${id}`, send('DELETE'))
    await measure(u, 'GET /api/notes/:id (not found / not yours)', `/api/notes/${id}`)
    await measure(u, 'POST /api/notes (invalid: refused by the rules)', '/api/notes', send('POST', { title: '' }))
    await measure(u, 'GET /api/projects', '/api/projects')
    await measure(u, 'GET /api/projects/:id', `/api/projects/${projects[0]}`)
    const p = await measure(u, 'POST /api/projects', '/api/projects', send('POST', { name: 'cost project' }))
    const pid = (await json<Row>(p.res)).id
    await measure(u, 'PATCH /api/projects/:id (rename)', `/api/projects/${pid}`, send('PATCH', { name: 'renamed' }))
    await measure(u, 'DELETE /api/projects/:id (no notes)', `/api/projects/${pid}`, send('DELETE'))
    await measure(u, 'GET /api/tags', '/api/tags')
    await measure(u, 'POST /api/tags', '/api/tags', send('POST', { name: 'new tag' }))
    await measure(u, 'POST /api/tags (duplicate → 409)', '/api/tags', send('POST', { name: 'new tag' }))
    await measure(u, 'GET /api/auth/get-session (every page)', '/api/auth/get-session')

    rows.push('| **Signed-in user, cookie copy expired** (every 60 s) | | | | |')
    await measure(u, 'GET /api/notes (first page, 20)', '/api/notes', {}, true)
    await measure(u, 'POST /api/notes (title only)', '/api/notes', send('POST', { title: 'cold' }), true)

    rows.push('| **Not signed in** | | | | |')
    await measure(new Client(undefined, handler), 'GET /api/notes (→ 401)', '/api/notes')

    // admin: role set in D1, then a passkey session (strong_auth) like test/crud/helpers.ts newAdmin()
    const a = new Client(undefined, handler)
    const aEmail = `cost-admin-${crypto.randomUUID().slice(0, 8)}@example.com`
    await a.signUp(aEmail)
    await env.DB.prepare("UPDATE user SET role = 'admin' WHERE email = ?").bind(aEmail).run()
    const admin = new Client(undefined, handler)
    await admin.signIn(aEmail, STRONG_PASSWORD)
    await env.DB.prepare('UPDATE session SET strong_auth = 1 WHERE user_id = (SELECT id FROM user WHERE email = ?)').bind(aEmail).run()
    for (let i = 0; i < 25; i++) await admin.fetch('/api/admin/audit', send('POST', { message: `a${i}` }))

    rows.push('| **Admin** (passkey session; the session and role are always re-read from D1) | | | | |')
    await measure(admin, 'GET /api/admin/audit (20)', '/api/admin/audit')
    const ann = await measure(admin, 'POST /api/admin/audit', '/api/admin/audit', send('POST', { message: 'cost' }))
    const aid = (await json<Row>(ann.res)).id
    await measure(admin, 'PATCH /api/admin/audit/:id', `/api/admin/audit/${aid}`, send('PATCH', { message: 'cost 2' }))
    await measure(admin, 'DELETE /api/admin/audit/:id', `/api/admin/audit/${aid}`, send('DELETE'))
    const weak = new Client(undefined, handler)
    await weak.signIn(aEmail, STRONG_PASSWORD)
    await measure(weak, 'GET /api/admin/audit (password session → 403 reauth)', '/api/admin/audit')

    console.log(['', '| Request | Status | Rows read | Rows written | Queries |', '|---|---|---|---|---|', ...rows].join('\n'))
    expect(rows.length).toBeGreaterThan(30)
  })
})
