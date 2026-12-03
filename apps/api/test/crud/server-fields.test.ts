// serverFields (docs/crud.md): columns only hooks write, e.g. a preview made from the text. Clients can't send them; a hook's
// value is written like any other. removeWith: rows of other tables deleted in the same batch as a removed row. Example table: doc
import { createExecutionContext, env } from 'cloudflare:test'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { getAuth } from '../../src/auth'
import { crudRoutes, defineResource } from '../../src/lib/crud'
import type { AppEnv } from '../../src/middleware/auth'
import { and, eq } from 'drizzle-orm'
import { doc, note } from '../fixtures/schema'
import { Client } from '../helpers'
import { json, unique } from './helpers'

const input = z.object({ title: z.string().min(1).max(80) }).strict()
/** body: the title in capitals, always made by the server */
const summarized = defineResource({
  name: 'summarized',
  table: doc,
  access: 'owner',
  operations: ['get', 'create', 'update', 'remove'],
  create: input,
  update: input.partial(),
  columns: { id: doc.id, title: doc.title, body: doc.body },
  serverFields: ['body'],
  // the notes named after the doc (no foreign key can point at it) go with it
  removeWith: (ctx, id, owned) => [ctx.db.delete(note).where(and(eq(note.title, id), owned))],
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

  it('removeWith: deleted in the same batch, only when the remove is allowed', async () => {
    const make = async () => {
      const c = new Client(undefined, (r) => app.fetch(r, env, createExecutionContext()))
      await c.signUp(unique('rw'))
      const id = ((await (await c.fetch('/api/auth/get-session')).json()) as { user: { id: string } }).user.id
      return Object.assign(c, { userId: id })
    }
    const owner = await make()
    const other = await make()
    const d = await json<{ id: string }>(await owner.post('/api/summarized', { title: 'doc' }))
    await env.DB.prepare('INSERT INTO note (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, 0, 0)')
      .bind(crypto.randomUUID(), owner.userId, d.id).run()
    const left = () => env.DB.prepare('SELECT count(*) AS n FROM note WHERE title = ?').bind(d.id).first('n')
    expect((await other.fetch(`/api/summarized/${d.id}`, { method: 'DELETE' })).status).toBe(404)
    expect(await left()).toBe(1)
    expect((await owner.fetch(`/api/summarized/${d.id}`, { method: 'DELETE' })).status).toBe(204)
    expect(await left()).toBe(0)
  })

  it('is checked when the resource is defined', () => {
    const base = { ...summarized, cache: undefined, meta: undefined } as never as Parameters<typeof defineResource>[0]
    expect(() => defineResource({ ...base, serverFields: ['nope'] } as never)).toThrow(/not a column/)
    expect(() => defineResource({ ...base, serverFields: ['title'] } as never)).toThrow(/clients would write it/)
    expect(() => defineResource({ ...base, serverFields: ['userId'] } as never)).toThrow(/always set/)
    expect(() => defineResource({ ...base, operations: ['get', 'create', 'update'], removeWith: () => [] } as never)).toThrow(/removeWith/)
  })
})
