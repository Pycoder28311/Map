import { env } from 'cloudflare:test'
import { describe, expect, it } from 'vitest'
import { measuredD1, type QueryCost } from '../../src/lib/crud/stats'
import { handle } from '../fixtures/app'
import { Client } from '../helpers'
import { json, unique, type PageOf } from './helpers'

// D1's own counters (rows read / written) per request, through the real routes and middleware.
let costs: QueryCost[] = []
const measuredEnv = { ...env, DB: measuredD1(env.DB, (q) => costs.push(q)) }
const total = () => ({ read: costs.reduce((s, q) => s + q.read, 0), written: costs.reduce((s, q) => s + q.written, 0), queries: costs.length })

async function measured(c: Client, path: string, init?: Parameters<Client['fetch']>[1]) {
  costs = []
  const res = await c.fetch(path, init)
  return { res, ...total() }
}

describe('rows read / written per function (note table: 5 secondary indexes)', () => {
  it('stays within the plan targets', async () => {
    const c = new Client(undefined, (r) => handle(r, measuredEnv as typeof env))
    await c.signUp(unique('cost'))
    const report: string[] = []
    const note = async (title: string) => json<{ id: string }>(await c.post('/api/notes', { title }))
    for (let i = 0; i < 30; i++) await note(`n${i}`)
    // make the table "lived in" with other users' rows too
    for (let i = 0; i < 40; i++) {
      await env.DB.prepare("INSERT INTO note (id, user_id, title, body, pinned, created_at, updated_at) VALUES (?, (SELECT id FROM user LIMIT 1 OFFSET 0), 'other', '', 0, ?, ?)")
        .bind(crypto.randomUUID(), i, i)
        .run()
    }

    const list = await measured(c, '/api/notes?limit=20')
    report.push(`list 20 rows       read ${list.read}  written ${list.written}  (${list.queries} queries)`)
    expect(list.res.status).toBe(200)
    expect(list.written).toBe(0)
    expect(list.read).toBeLessThanOrEqual(21 + 1) // the page + 1 (next-page check)

    const id = (await json<PageOf<{ id: string }>>(list.res)).items[0]!.id
    const get = await measured(c, `/api/notes/${id}`)
    report.push(`get                read ${get.read}  written ${get.written}`)
    expect(get.read).toBeLessThanOrEqual(1)
    expect(get.written).toBe(0)

    const create = await measured(c, '/api/notes', { method: 'POST', json: { title: 'new' } })
    report.push(`create             read ${create.read}  written ${create.written}`)
    expect(create.res.status).toBe(201)

    const same = await measured(c, `/api/notes/${id}`, { method: 'PATCH', json: { title: (await json<{ title: string }>(get.res)).title } })
    report.push(`update, no change  read ${same.read}  written ${same.written}`)
    expect(same.written).toBe(0)
    expect(same.read).toBeLessThanOrEqual(1)

    const change = await measured(c, `/api/notes/${id}`, { method: 'PATCH', json: { body: 'changed' } })
    report.push(`update body        read ${change.read}  written ${change.written}`)
    expect(change.written).toBeLessThan(create.written) // only changed indexes are rewritten

    const remove = await measured(c, `/api/notes/${id}`, { method: 'DELETE' })
    report.push(`remove             read ${remove.read}  written ${remove.written}`)
    expect(remove.res.status).toBe(204)

    const inc = await measured(c, '/api/notes?limit=20&include=project,tags,settings')
    report.push(`list 20 + 3 includes read ${inc.read}  written ${inc.written}  (${inc.queries} queries, 1 round trip for includes)`)
    expect(inc.written).toBe(0)
    expect(inc.queries).toBe(3) // the list + 1 query per included relation, not 1 per row
    // nothing linked: the many-to-many looks up each row's links once in the junction's primary key
    // (1 index row per row, relations.ts: CROSS JOIN); the other relations add (almost) nothing
    expect(inc.read).toBeLessThanOrEqual(list.read + 20 + 2)
    console.log('\n' + report.join('\n'))
  })
})

describe('measuredD1', () => {
  it('keeps every column of a join whose tables share column names (raw rows), and still counts the reads', async () => {
    const seen: QueryCost[] = []
    const db = measuredD1(env.DB, (q) => seen.push(q))
    const rows = await db.prepare("SELECT a.v, b.v FROM (SELECT 1 AS v) a JOIN (SELECT 2 AS v) b").raw()
    expect(rows).toEqual([[1, 2]])
    expect(seen).toHaveLength(1)
  })
})
