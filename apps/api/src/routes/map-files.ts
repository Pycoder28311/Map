// A map's board file (docs/plans/38, 49): everything drawn on a map, one file in the private BOARDS bucket per map. The map's row is the
// maps resource (resources/maps.ts); these routes read and write its file, with the same access rule (lib/crud/share.ts): anyone who may
// open the map reads it, its owner and its editors save it, only its owner branches or copies into it.
//
//   GET  /api/maps/:id/file                the file's bytes and version (X-File-Version); 204 for a map never saved
//   PUT  /api/maps/:id/file?baseVersion=   a new file over that version; 409 when another was saved since
//   POST /api/maps/:id/branches            multipart `title`, `file`: a branch with this file (the owner only)
//   POST /api/maps/:id/file/copy { from }  Duplicate's copy of another of the owner's maps' file
//
// Every save writes a new key, so a save is all or nothing: the row moves to the new key only if it is still at the version the save
// replaces, then the old file is deleted (a save that lost deletes its own new file). The file's contents are never read here.
import { BOARD_FILE_MAX, DATA, FILE_VERSION_HEADER, mapFileCopy, mapFileSave, rowId, type MapFileSaved } from '@map/shared'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { Hono, type Context } from 'hono'
import { z } from 'zod'
import { getDb } from '../db'
import { maps as t } from '../db/schema'
import type { CrudCtx, CrudDb } from '../lib/crud/define'
import { hidden, output } from '../lib/crud/relations'
import { editableRows, readWithAccess } from '../lib/crud/share'
import { forbidden, HttpError, notFound } from '../lib/errors'
import { validate } from '../lib/validate'
import { requireAuth, type AuthedEnv } from '../middleware/auth'
import { maps } from '../resources/maps'

const idParam = z.object({ id: rowId })

/** A new key for a board file: every save writes a new one */
const newKey = () => `boards/${crypto.randomUUID()}.bin`

const notFoundMap = () => notFound('Map not found')
const tooBig = () => new HttpError(413, 'FILE_TOO_LARGE', `A map's file must be under ${BOARD_FILE_MAX / 1024 / 1024} MB`)
const conflict = (version: number) => new HttpError(409, 'CONFLICT', 'A newer version was saved', [{ path: 'version', message: String(version) }])

/** The body's bytes, refused when too big (by its Content-Length first, before reading it) or empty */
async function fileBytes(declared: string | undefined, read: () => Promise<ArrayBuffer>) {
  if (Number(declared ?? 0) > BOARD_FILE_MAX) throw tooBig()
  const bytes = await read()
  if (bytes.byteLength > BOARD_FILE_MAX) throw tooBig()
  if (bytes.byteLength === 0) throw new HttpError(400, 'VALIDATION_FAILED', 'Invalid input', [{ path: 'file', message: 'Empty file' }])
  return bytes
}

function ctxOf(c: Context<AuthedEnv>): CrudCtx {
  return {
    db: getDb(c.env) as unknown as CrudDb,
    env: c.env,
    user: { id: c.var.user.id },
    waitUntil: (p) => c.executionCtx.waitUntil(p.catch((e: unknown) => console.error(e))),
  }
}

/** The map, its file's key and what the caller may do with it, in one read (the row and their right); null when they may not see it */
async function openMap(ctx: CrudCtx, id: string) {
  const found = await readWithAccess(maps, ctx, id, { __key: hidden(t.fileKey, '__key') })
  if (!found) return null
  return { row: found.row as { fileVersion: number; __key: string | null }, access: found.access }
}

const put = (env: AuthedEnv['Bindings'], key: string, bytes: ArrayBuffer) =>
  env.BOARDS.put(key, bytes, { httpMetadata: { contentType: 'application/octet-stream' } })

/**
 * Saves a map's file over version `base`, by its owner or an editor: one read (who may), the new file, then one batch (the old key, and
 * the row moved to the new key only if it is still at `base` and the caller may still edit it). Written: the old file is deleted. Not
 * written: the new one is, and 409 (another version was saved since) or 404 (gone, or no longer theirs to edit)
 */
async function saveFile(ctx: CrudCtx, id: string, base: number, bytes: ArrayBuffer): Promise<MapFileSaved> {
  const allowed = await openMap(ctx, id)
  if (!allowed) throw notFoundMap()
  if (allowed.access === 'reader') throw forbidden('You can only read this map')
  const key = newKey()
  await put(ctx.env, key, bytes)
  const savedAt = new Date()
  let before: { fileKey: string | null; fileVersion: number }[]
  let written: { fileVersion: number }[]
  try {
    ;[before, written] = (await ctx.db.batch([
      ctx.db.select({ fileKey: t.fileKey, fileVersion: t.fileVersion }).from(t).where(eq(t.id, id)),
      ctx.db
        .update(t)
        .set({ fileKey: key, fileVersion: sql`${t.fileVersion} + 1`, fileSize: bytes.byteLength, savedAt, editedBy: ctx.user!.id })
        // who may is checked again inside the write (a right taken away a moment ago is respected)
        .where(and(eq(t.id, id), eq(t.fileVersion, base), editableRows(maps, ctx)))
        .returning({ fileVersion: t.fileVersion }),
    ])) as [typeof before, typeof written]
  } catch (error) {
    await ctx.env.BOARDS.delete(key)
    throw error
  }
  if (written.length === 0) {
    await ctx.env.BOARDS.delete(key)
    if (before.length === 0 || before[0]!.fileVersion === base) throw notFoundMap()
    throw conflict(before[0]!.fileVersion)
  }
  const old = before[0]?.fileKey
  if (old) await ctx.env.BOARDS.delete(old)
  return { version: written[0]!.fileVersion, savedAt: savedAt.toISOString() }
}

/**
 * A branch of one of the owner's maps (docs/plans/38): a new map in the source's branch group with `file` (the board open in the app)
 * as its file. One read, then one batch: the new row and, for the group's first branch, the source becoming the group's root
 */
async function createBranch(ctx: CrudCtx, sourceId: string, title: string, file: ArrayBuffer) {
  const me = ctx.user!.id
  const source = (await ctx.db.select().from(t).where(and(eq(t.id, sourceId), eq(t.userId, me))).limit(1))[0]
  if (!source) throw notFoundMap()
  const root = source.branchOf || source.id
  const key = newKey()
  await put(ctx.env, key, file)
  try {
    const insert = ctx.db
      .insert(t)
      .values({
        id: crypto.randomUUID(),
        userId: me,
        title,
        branchOf: root,
        position: source.position,
        forkedFrom: source.id,
        forkedVersion: source.fileVersion,
        fileKey: key,
        fileVersion: 1,
        fileSize: file.byteLength,
        savedAt: new Date(),
      })
      .returning()
    const json = (row: Record<string, unknown>) => output(maps, row, ctx)
    if (source.branchOf) {
      const [made] = (await ctx.db.batch([insert])) as [Record<string, unknown>[]]
      return { map: json(made[0]!), root: null }
    }
    // (branch_of is in no index: the root's update is one write)
    const [made, rooted] = (await ctx.db.batch([insert, ctx.db.update(t).set({ branchOf: source.id }).where(eq(t.id, source.id)).returning()])) as [
      Record<string, unknown>[],
      Record<string, unknown>[],
    ]
    return { map: json(made[0]!), root: rooted[0] ? json(rooted[0]) : null }
  } catch (error) {
    await ctx.env.BOARDS.delete(key)
    throw error
  }
}

/** Duplicate's copy of a map's file (the row was made by POST /api/maps): `from`'s file under a new key, for map `to`. null: nothing to copy */
async function copyFile(ctx: CrudCtx, to: string, from: string): Promise<MapFileSaved | null> {
  const rows = await ctx.db
    .select({ id: t.id, fileKey: t.fileKey })
    .from(t)
    .where(and(inArray(t.id, [to, from]), eq(t.userId, ctx.user!.id)))
  const target = rows.find((r) => r.id === to)
  const source = rows.find((r) => r.id === from)
  if (!target || !source) throw notFoundMap()
  if (!source.fileKey) return null
  const object = await ctx.env.BOARDS.get(source.fileKey)
  if (!object) return null
  const bytes = await object.arrayBuffer()
  const key = newKey()
  await put(ctx.env, key, bytes)
  const savedAt = new Date()
  const written = await ctx.db
    .update(t)
    .set({ fileKey: key, fileVersion: sql`${t.fileVersion} + 1`, fileSize: bytes.byteLength, savedAt })
    .where(and(eq(t.id, to), eq(t.userId, ctx.user!.id)))
    .returning({ fileVersion: t.fileVersion })
  if (!written[0]) {
    await ctx.env.BOARDS.delete(key)
    throw notFoundMap()
  }
  if (target.fileKey) await ctx.env.BOARDS.delete(target.fileKey)
  return { version: written[0].fileVersion, savedAt: savedAt.toISOString() }
}

export const mapFileRoutes = new Hono<AuthedEnv>()
  .get('/:id/file', requireAuth, validate('param', idParam), async (c) => {
    const found = await openMap(ctxOf(c), c.req.valid('param').id)
    if (!found) throw notFoundMap()
    const headers = { [FILE_VERSION_HEADER]: String(found.row.fileVersion), 'Cache-Control': 'private, no-store' }
    const object = found.row.__key ? await c.env.BOARDS.get(found.row.__key) : null
    if (!object) return c.body(null, 204, headers)
    return new Response(object.body, { headers: { ...headers, 'Content-Type': 'application/octet-stream' } })
  })
  .put('/:id/file', requireAuth, validate('param', idParam), validate('query', mapFileSave), async (c) => {
    const bytes = await fileBytes(c.req.header('content-length'), () => c.req.arrayBuffer())
    return c.json(await saveFile(ctxOf(c), c.req.valid('param').id, c.req.valid('query').baseVersion, bytes))
  })
  .post('/:id/branches', requireAuth, validate('param', idParam), async (c) => {
    const body = await c.req.parseBody()
    const title = DATA.maps.fields.title.zod.safeParse(body.title)
    if (!title.success || !title.data) throw new HttpError(400, 'VALIDATION_FAILED', 'Invalid input', [{ path: 'title', message: 'Needs a title' }])
    const file = body.file
    if (!(file instanceof File)) throw new HttpError(400, 'VALIDATION_FAILED', 'Invalid input', [{ path: 'file', message: 'Missing file' }])
    const bytes = await fileBytes(String(file.size), () => file.arrayBuffer())
    return c.json(await createBranch(ctxOf(c), c.req.valid('param').id, title.data, bytes), 201)
  })
  .post('/:id/file/copy', requireAuth, validate('param', idParam), validate('json', mapFileCopy), async (c) => {
    const copied = await copyFile(ctxOf(c), c.req.valid('param').id, c.req.valid('json').from)
    return copied ? c.json(copied) : c.body(null, 204)
  })
