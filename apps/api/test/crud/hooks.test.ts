import { createExecutionContext, env } from 'cloudflare:test'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { getAuth } from '../../src/auth'
import { crudRoutes, defineResource } from '../../src/lib/crud'
import { forbidden } from '../../src/lib/errors'
import { errorBody } from '../../src/lib/errors'
import type { AppEnv } from '../../src/middleware/auth'
import { note } from '../fixtures/schema'
import { Client } from '../helpers'
import { json, unique } from './helpers'

const calls: string[] = []
const body = z.object({ title: z.string().min(1).max(120) }).strict()

/** Example notes with every kind of custom logic, passed as arguments */
const hooked = defineResource({
  name: 'hooked',
  table: note,
  access: 'owner',
  operations: ['list', 'get', 'create', 'update', 'remove'],
  create: body,
  update: body.partial(),
  columns: { id: note.id, title: note.title, createdAt: note.createdAt },
  middleware: {
    create: [
      async (c, next) => {
        if (c.req.header('x-block') === 'yes') return c.json(errorBody('BLOCKED', 'Blocked by middleware'), 418)
        await next()
      },
    ],
  },
  hooks: {
    beforeCreate: async (_ctx, input) => {
      if (input.title === 'forbidden') throw forbidden('Not this title')
      calls.push('beforeCreate')
      // a buggy hook trying to set protected fields: they are dropped, id/owner come from the server
      return { ...input, title: input.title.toUpperCase(), userId: 'someone-else', id: 'chosen' } as typeof input
    },
    afterCreate: async (_ctx, row) => void calls.push(`afterCreate:${row.title}`),
    beforeUpdate: async (_ctx, row, input) => {
      calls.push(`beforeUpdate:${row.title}`)
      if (row.title === 'LOCKED') throw forbidden('This note is locked')
      return input
    },
    afterUpdate: async (_ctx, row, before) => void calls.push(`afterUpdate:${before.title}->${row.title}`),
    beforeRemove: async (_ctx, row) => {
      if (row.title === 'KEEP') throw forbidden('Keep this one')
    },
    // the whole stored row: also `body`, which this resource never returns
    afterRemove: async (ctx, row) => ctx.waitUntil(Promise.resolve(calls.push(`afterRemove:${row.title}:${typeof row.body}`))),
  },
  serialize: (row, ctx) => ({ ...row, shout: `${row.title}!`, mine: ctx.user?.id !== undefined }),
})

const app = new Hono<AppEnv>().basePath('/api')
app.on(['GET', 'POST'], '/auth/*', (c) => getAuth(c.env).handler(c.req.raw))
app.onError((err) => (err instanceof HTTPException ? err.getResponse() : Response.json({ code: 'INTERNAL' }, { status: 500 })))
app.route('/hooked', crudRoutes(hooked))
const client = async () => {
  const c = new Client(undefined, (r) => app.fetch(r, env, createExecutionContext()))
  await c.signUp(unique('hk'))
  return c
}

describe('hooks, middleware and serialize (custom logic per table / operation)', () => {
  it('beforeCreate can change input but never protected fields; afterCreate runs; serialize shapes output', async () => {
    const c = await client()
    const res = await c.post('/api/hooked', { title: 'hello' })
    expect(res.status).toBe(201)
    const row = await json<{ id: string; title: string; shout: string; mine: boolean }>(res)
    expect(row.title).toBe('HELLO')
    expect(row.shout).toBe('HELLO!')
    expect(row.mine).toBe(true)
    expect(row.id).not.toBe('chosen')
    const stored = await env.DB.prepare('SELECT id, user_id FROM note WHERE id = ?').bind(row.id).first<{ user_id: string }>()
    expect(stored!.user_id).not.toBe('someone-else')
    expect(calls).toContain('afterCreate:HELLO')
    // serialize also shapes lists
    expect((await json<{ items: { shout: string }[] }>(await c.fetch('/api/hooked'))).items[0]!.shout).toBe('HELLO!')
  })

  it('hooks can refuse (403) and see the current row; middleware can stop one operation', async () => {
    const c = await client()
    expect((await c.post('/api/hooked', { title: 'forbidden' })).status).toBe(403)
    expect((await c.post('/api/hooked', { title: 'x' }, { 'x-block': 'yes' })).status).toBe(418)
    const locked = await json<{ id: string }>(await c.post('/api/hooked', { title: 'locked' }))
    expect((await c.fetch(`/api/hooked/${locked.id}`, { method: 'PATCH', json: { title: 'new' } })).status).toBe(403)
    const keep = await json<{ id: string }>(await c.post('/api/hooked', { title: 'keep' }))
    expect((await c.fetch(`/api/hooked/${keep.id}`, { method: 'DELETE' })).status).toBe(403)

    const free = await json<{ id: string }>(await c.post('/api/hooked', { title: 'free' }))
    expect((await c.fetch(`/api/hooked/${free.id}`, { method: 'PATCH', json: { title: 'FREER' } })).status).toBe(200)
    expect(calls).toContain('afterUpdate:FREE->FREER')
    expect((await c.fetch(`/api/hooked/${free.id}`, { method: 'DELETE' })).status).toBe(204)
    await new Promise((r) => setTimeout(r, 20))
    expect(calls).toContain('afterRemove:FREER:string')
  })

  it("hooks never run for someone else's row (ownership is checked first)", async () => {
    const a = await client()
    const b = await client()
    const row = await json<{ id: string }>(await a.post('/api/hooked', { title: 'mine' }))
    calls.length = 0
    expect((await b.fetch(`/api/hooked/${row.id}`, { method: 'PATCH', json: { title: 'x' } })).status).toBe(404)
    expect(calls.some((c) => c.startsWith('beforeUpdate'))).toBe(false)
  })
})
