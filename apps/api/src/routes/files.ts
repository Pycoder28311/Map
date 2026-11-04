import { MAX_UPLOAD_BYTES } from '@backendformat/shared'
import { and, desc, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { getDb } from '../db'
import { file } from '../db/schema'
import { requireUser } from '../middleware/session'
import type { AppEnv } from '../types'

const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf'])

/** Example R2 usage: the bytes go to the bucket, the metadata to D1. Every route needs a signed-in user */
export const files = new Hono<AppEnv>()
  .use(requireUser)
  .get('/', async (c) => {
    const user = c.get('user')!
    const rows = await getDb(c.env)
      .select({ id: file.id, name: file.name, contentType: file.contentType, size: file.size, createdAt: file.createdAt })
      .from(file)
      .where(eq(file.userId, user.id))
      .orderBy(desc(file.createdAt))
    return c.json(rows.map((f) => ({ ...f, createdAt: f.createdAt.toISOString() })))
  })
  // multipart/form-data with a `file` field
  .post('/', async (c) => {
    const user = c.get('user')!
    const body = await c.req.parseBody()
    const upload = body['file']
    if (!(upload instanceof File)) return c.json({ error: 'Send a "file" field' }, 400)
    if (upload.size > MAX_UPLOAD_BYTES) return c.json({ error: 'File too large' }, 413)
    if (!ALLOWED_TYPES.has(upload.type)) return c.json({ error: 'File type not allowed' }, 415)

    const key = `users/${user.id}/${crypto.randomUUID()}`
    await c.env.BUCKET.put(key, upload.stream(), { httpMetadata: { contentType: upload.type } })
    try {
      const [row] = await getDb(c.env)
        .insert(file)
        .values({ userId: user.id, key, name: upload.name, contentType: upload.type, size: upload.size })
        .returning({ id: file.id })
      return c.json({ id: row!.id }, 201)
    } catch (err) {
      await c.env.BUCKET.delete(key) // don't leave an orphan object behind
      throw err
    }
  })
  .get('/:id', async (c) => {
    const user = c.get('user')!
    const row = await getDb(c.env).query.file.findFirst({
      where: and(eq(file.id, c.req.param('id')), eq(file.userId, user.id)),
    })
    if (!row) return c.json({ error: 'Not found' }, 404)
    const object = await c.env.BUCKET.get(row.key)
    if (!object) return c.json({ error: 'Not found' }, 404)
    return c.body(object.body as ReadableStream, 200, {
      'Content-Type': row.contentType,
      'Content-Length': String(row.size),
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(row.name)}`,
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    })
  })
  .delete('/:id', async (c) => {
    const user = c.get('user')!
    const db = getDb(c.env)
    const [row] = await db
      .delete(file)
      .where(and(eq(file.id, c.req.param('id')), eq(file.userId, user.id)))
      .returning({ key: file.key })
    if (!row) return c.json({ error: 'Not found' }, 404)
    await c.env.BUCKET.delete(row.key)
    return c.body(null, 204)
  })
