// serverFields (docs/crud.md): columns only hooks write, e.g. a preview made from the text. Clients can't send them; a hook's
// value is written like any other, and an update that doesn't change it writes nothing for it. Example table: doc
import { createExecutionContext, env } from 'cloudflare:test'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { getAuth } from '../../src/auth'
import { crudRoutes, defineResource } from '../../src/lib/crud'
import type { AppEnv } from '../../src/middleware/auth'
import { doc } from '../fixtures/schema'
import { Client } from '../helpers'
import { json, unique } from './helpers'

const input = z.object({ title: z.string().min(1).max(80) }).strict()
/** body: the title in capitals, always made by the server */
const summarized = defineResource({
  name: 'summarized',
  table: doc,
  access: 'owner',
  operations: ['get', 'create', 'update'],
  create: input,
  update: input.partial(),
  columns: { id: doc.id, title: doc.title, body: doc.body },
  serverFields: ['body'],
  hooks: {
    beforeCreate: (_ctx, i) => ({ ...i, body: i.title.toUpperCase(), pinned: true }) as typeof i,
    beforeUpdate: (_ctx, _row, i) => (i.title === undefined ? i : ({ ...i, body: i.title.toUpperCase() } as typeof i)),
  },
})

const app = new Hono<AppEnv>().basePath('/api')
app.on(['GET', 'POST'], '/auth/*', (c) => getAuth(c.env).handler(c.req.raw))
app.onError((err) => (err instanceof HTTPException ? err.getResponse() : Response.json({ code: 'INTERNAL' }, { status: 500 })))
app.route('/summarized', crudRoutes(summarized))

describe('serverFields', () => {
  it("a hook writes them; clients can't; anything else a hook adds is still dropped", async () => {
    const c = new Client(undefined, (r) => app.fetch(r, env, createExecutionContext()))
    await c.signUp(unique('sf'))
    const made = await json<{ id: string; body: string }>(await c.post('/api/summarized', { title: 'hello' }))
    expect(made.body).toBe('HELLO')
    // pinned is not a server field: dropped
    expect(await env.DB.prepare('SELECT pinned FROM doc WHERE id = ?').bind(made.id).first('pinned')).toBe(0)
    const patch = (body: Record<string, unknown>) => c.fetch(`/api/summarized/${made.id}`, { method: 'PATCH', json: body })
    expect(await json(await patch({ title: 'again' }))).toMatchObject({ title: 'again', body: 'AGAIN' })
    expect((await patch({ body: 'mine' })).status).toBe(400)
  })

  it('is checked when the resource is defined', () => {
    const base = { ...summarized, cache: undefined, meta: undefined } as never as Parameters<typeof defineResource>[0]
    expect(() => defineResource({ ...base, serverFields: ['nope'] } as never)).toThrow(/not a column/)
    expect(() => defineResource({ ...base, serverFields: ['title'] } as never)).toThrow(/clients would write it/)
    expect(() => defineResource({ ...base, serverFields: ['userId'] } as never)).toThrow(/always set/)
  })
})
