import { zValidator } from '@hono/zod-validator'
import { createNoteSchema } from '@backendformat/shared'
import { and, desc, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { getDb } from '../db'
import { note } from '../db/schema'
import { requireUser } from '../middleware/session'
import type { AppEnv } from '../types'

/** Example CRUD with Drizzle + D1. Every route needs a signed-in user */
export const notes = new Hono<AppEnv>()
  .use(requireUser)
  .get('/', async (c) => {
    const user = c.get('user')!
    const rows = await getDb(c.env)
      .select()
      .from(note)
      .where(eq(note.userId, user.id))
      .orderBy(desc(note.createdAt))
    return c.json(rows.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() })))
  })
  .post('/', zValidator('json', createNoteSchema), async (c) => {
    const user = c.get('user')!
    const input = c.req.valid('json')
    const [row] = await getDb(c.env)
      .insert(note)
      .values({ ...input, userId: user.id })
      .returning()
    return c.json({ ...row!, createdAt: row!.createdAt.toISOString() }, 201)
  })
  .delete('/:id', async (c) => {
    const user = c.get('user')!
    const deleted = await getDb(c.env)
      .delete(note)
      .where(and(eq(note.id, c.req.param('id')), eq(note.userId, user.id)))
      .returning({ id: note.id })
    if (deleted.length === 0) return c.json({ error: 'Not found' }, 404)
    return c.body(null, 204)
  })
