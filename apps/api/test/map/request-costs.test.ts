// D1 rows read / written by Map's own requests (docs/plans/49 §4, 50), through the real Worker (src/index.ts) with the same middleware,
// Better Auth and routes. Prints the table; docs/request-costs.md keeps a copy ("Map's tables"). The limits below catch a change
// that makes a common request cost more without anyone noticing
import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import worker from '../../src/index'
import { measuredD1, type QueryCost } from '../../src/lib/crud/stats'
import { Client } from '../helpers'
import { unique } from './helpers'

let costs: QueryCost[] = []
const measuredEnv = { ...env, DB: measuredD1(env.DB, (q) => costs.push(q)) } as typeof env
const handler = async (req: Request) => {
  const ctx = createExecutionContext()
  const res = await worker.fetch(req, measuredEnv as never, ctx)
  await waitOnExecutionContext(ctx)
  return res
}

type Row = { id: string }
const rows: string[] = []
const measured = new Map<string, { read: number; written: number }>()
const json = async <T,>(res: Response) => (await res.clone().json()) as T

async function measure(c: Client, label: string, path: string, init: Parameters<Client['fetch']>[1] = {}) {
  costs = []
  const res = await c.fetch(path, init)
  const read = costs.reduce((s, q) => s + q.read, 0)
  const written = costs.reduce((s, q) => s + q.written, 0)
  rows.push(`| ${label} | ${res.status} | ${read} | ${written} | ${costs.length} |`)
  measured.set(label, { read, written })
  return res
}
const send = (method: string, body?: unknown) => ({ method, json: body })

describe("rows read / written per request (Map's tables)", () => {
  it('measures every request', async () => {
    const u = new Client(undefined, handler)
    await u.signUp(unique('cost'))
    const other = new Client(undefined, handler)
    await other.signUp(unique('cost-other'))
    const project = await json<Row>(await u.post('/api/projects', { title: 'P' }))
    for (let i = 0; i < 30; i++) await u.post('/api/notes', { title: `n${i}`, content: '<p>text</p>', projectId: i % 2 ? project.id : null })
    for (let i = 0; i < 20; i++) await other.post('/api/notes', { title: `o${i}` })
    const map = await json<Row>(await u.post('/api/maps', { title: 'M' }))

    rows.push('| **Signed-in user** (session from the cookie copy) | | | | |')
    await measure(u, 'GET /api/notes (first page, 20)', '/api/notes')
    await measure(u, 'GET /api/notes?projectId=… (a project page)', `/api/notes?projectId=${project.id}`)
    await measure(u, 'GET /api/notes?archived=true (the Trash)', '/api/notes?archived=true')
    const made = await measure(u, 'POST /api/notes (placed first: 5 tables)', '/api/notes', send('POST', { title: 'new', content: '<p>x</p>' }))
    const note = await json<Row>(made)
    await measure(u, 'POST /api/notes (in a project)', '/api/notes', send('POST', { title: 'p', projectId: project.id }))
    await measure(u, 'GET /api/notes/:id', `/api/notes/${note.id}`)
    await measure(u, 'PATCH /api/notes/:id (text + preview, new version)', `/api/notes/${note.id}`, send('PATCH', { content: '<p>y</p>', baseVersion: 0 }))
    await measure(u, 'PATCH /api/notes/:id (pin)', `/api/notes/${note.id}`, send('PATCH', { pinned: true }))
    await measure(u, 'PATCH /api/notes/:id (nothing changes)', `/api/notes/${note.id}`, send('PATCH', { pinned: true }))
    await measure(u, 'PATCH /api/notes/:id (stale baseVersion → 409)', `/api/notes/${note.id}`, send('PATCH', { content: '<p>z</p>', baseVersion: 0 }))
    await measure(u, 'DELETE /api/notes/:id (+ rights, invitations)', `/api/notes/${note.id}`, send('DELETE'))
    const folder = await json<Row>(await u.post('/api/folders', { title: 'F' }))
    const sub = await json<Row>(await u.post('/api/folders', { title: 'S' }))
    await measure(u, 'PATCH /api/folders/:id (into a project)', `/api/folders/${folder.id}`, send('PATCH', { projectId: project.id }))
    await measure(u, 'PATCH /api/folders/:id (into a folder: cycle check)', `/api/folders/${sub.id}`, send('PATCH', { folderId: folder.id }))
    await measure(u, 'GET /api/maps/:id/file (never saved)', `/api/maps/${map.id}/file`)
    const board = { method: 'PUT', body: new Uint8Array(1000), headers: { 'content-type': 'application/octet-stream' } }
    await measure(u, 'PUT /api/maps/:id/file', `/api/maps/${map.id}/file?baseVersion=0`, board)
    await measure(u, 'GET /api/maps/:id/file', `/api/maps/${map.id}/file`)
    await measure(u, 'POST /api/legacy-ids (3 kinds)', '/api/legacy-ids', send('POST', { keys: ['note:1', 'map:2', 'project:3'] }))
    await measure(u, 'GET /api/layouts', '/api/layouts')

    // ── the social routes (docs/plans/50) ──
    const meOther = await json<{ user: { id: string } }>(await other.fetch('/api/auth/get-session'))
    const article = await json<Row>(await u.post('/api/articles', { title: 'A', autolinkers: [] }))
    await measure(u, 'POST /api/follows', '/api/follows', send('POST', { userId: meOther.user.id }))
    await other.post('/api/follows', { userId: (await json<{ user: { id: string } }>(await u.fetch('/api/auth/get-session'))).user.id })
    await measure(u, 'GET /api/follows?direction=followers', '/api/follows?direction=followers')
    await measure(u, 'GET /api/follows/counts', '/api/follows/counts')
    const inv = await json<Row>(
      await measure(u, 'POST /api/invitations (collaboration)', '/api/invitations', send('POST', { type: 'collaboration', recipientId: meOther.user.id, objectType: 'articles', objectId: article.id, payload: { role: 'editor' } })),
    )
    await measure(other, 'GET /api/invitations/pending-count', '/api/invitations/pending-count')
    await measure(other, 'GET /api/invitations?box=inbox', '/api/invitations?box=inbox')
    await measure(other, 'PATCH /api/invitations/:id (accept)', `/api/invitations/${inv.id}`, send('PATCH', { status: 'accepted' }))
    await measure(other, 'GET /api/shared', '/api/shared')
    await measure(u, 'GET /api/object-rights/editor-counts', '/api/object-rights/editor-counts')
    await measure(u, 'GET /api/object-rights (a row\'s people)', `/api/object-rights?objectType=articles&objectId=${article.id}`)
    await measure(u, 'POST /api/object-rights/apply (public)', '/api/object-rights/apply', send('POST', { objectType: 'articles', objectId: article.id, visibility: 'public' }))
    const msg = await json<Row>(await measure(other, 'POST /api/messages (an editor)', '/api/messages', send('POST', { articleId: article.id, title: 'm' })))
    await measure(u, 'GET /api/messages/:id (+ newest replies)', `/api/messages/${msg.id}`)
    await measure(u, 'GET /api/messages?articleId= (Not in the text)', `/api/messages?articleId=${article.id}`)
    await measure(u, 'POST /api/message-replies', '/api/message-replies', send('POST', { messageId: msg.id, content: 'r' }))
    const top = await json<Row>(await measure(u, 'POST /api/comments (top)', '/api/comments', send('POST', { articleId: article.id, content: 'c' })))
    await measure(other, 'POST /api/comments (a reply)', '/api/comments', send('POST', { articleId: article.id, content: 'r', parentId: top.id }))
    await measure(other, 'GET /api/comments?articleId=', `/api/comments?articleId=${article.id}`)
    await measure(other, 'GET /api/explore (first page)', '/api/explore')
    await measure(u, 'GET /api/users/lookup', '/api/users/lookup?email=nobody@example.com')

    console.log(['', '| Request | Status | Rows read | Rows written | Queries |', '|---|---|---|---|---|', ...rows].join('\n'))
    // reads by index: a page is its rows (+1 for "is there a next page"), never the table
    expect(measured.get('GET /api/notes (first page, 20)')!.read).toBeLessThanOrEqual(21)
    expect(measured.get('GET /api/notes/:id')!.read).toBeLessThanOrEqual(2)
    expect(measured.get('PATCH /api/notes/:id (nothing changes)')!.written).toBe(0)
    expect(measured.get('PATCH /api/notes/:id (stale baseVersion → 409)')!.written).toBe(0)
    // one row (its primary keys and the caller's right), never the table
    expect(measured.get('GET /api/messages/:id (+ newest replies)')!.read).toBeLessThanOrEqual(4)
    expect(measured.get('GET /api/invitations/pending-count')!.read).toBeLessThanOrEqual(2)
  })
})
