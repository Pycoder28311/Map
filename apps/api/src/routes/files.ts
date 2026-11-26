// Uploads (Cloudflare R2), for images and documents. On only when the FILES bucket is bound in
// wrangler.jsonc (`npm run init-site -- --create-bucket`); otherwise every /api/files path is 404.
//
//   POST   /api/files      signed in; multipart form with the file in "file" → 201 UploadedFile
//   GET    /api/files/:id  anyone: the file itself (public by its unguessable address)
//   GET    /api/files      signed in: your files (CRUD list)  ·  DELETE /api/files/:id: delete one
//
// Safety: the type comes from the file's first bytes (packages/shared/src/files.ts), never from its
// name or what the browser says; sizes and the per-user count come from site.uploads; files are
// served with a Content-Type of their own type only, nosniff, a sandbox CSP, and documents as a
// download, so an uploaded file can never run as a page of this site.
import { detectFileType, FILE_HEADER_BYTES, maxFileBytes, site } from '@backendformat/shared'
import { count, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { getDb } from '../db'
import { file } from '../db/schema'
import { crudRoutes } from '../lib/crud'
import { HttpError, notFound, unauthorized } from '../lib/errors'
import { logRefusal } from '../lib/refusals'
import { loadSession, type AppEnv } from '../middleware/auth'
import { fileUrl, files } from '../resources/files'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
/** The form around the file (boundary, field name, file name) is small */
const FORM_OVERHEAD = 16 * 1024
const largest = Math.max(site.uploads.imageMaxBytes, site.uploads.documentMaxBytes)

function refuse(req: Request, status: 400 | 409 | 413 | 415, code: string, message: string): never {
  logRefusal(req, 'upload_refused', status, { code })
  throw new HttpError(status, code, message)
}

/** The name from the uploader's computer, safe to show: no folders, no control characters, ≤ 120 */
export function cleanFileName(name: string) {
  // eslint-disable-next-line no-control-regex
  const base = name.split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '').trim()
  return base.slice(0, 120) || 'file'
}

/** The one edge-cache key per file (no headers: cookies never matter) */
const cacheKey = (req: Request, id: string) => new Request(new URL(fileUrl(id), req.url).toString())

export function fileRoutes() {
  const app = new Hono<AppEnv>()
    // uploads are off until the bucket is bound
    .use(async (c, next) => {
      if (!c.env.FILES) throw notFound()
      await next()
    })

    .post(
      '/',
      bodyLimit({
        maxSize: largest + FORM_OVERHEAD,
        onError: (c) => refuse(c.req.raw, 413, 'FILE_TOO_LARGE', 'The file is too large.'),
      }),
      async (c) => {
        const env = c.env
        const session = await loadSession(c)
        if (!session) throw unauthorized()
        const user = session.user
        let form: FormData
        try {
          form = await c.req.formData()
        } catch {
          refuse(c.req.raw, 400, 'BAD_REQUEST', 'Send the file as a form (multipart/form-data).')
        }
        const f = form.get('file')
        if (!(f instanceof File) || f.size === 0) refuse(c.req.raw, 400, 'BAD_REQUEST', 'Choose a file.')
        const type = detectFileType(new Uint8Array(await f.slice(0, FILE_HEADER_BYTES).arrayBuffer()))
        if (!type) refuse(c.req.raw, 415, 'UNSUPPORTED_FILE_TYPE', 'Only JPEG, PNG, WebP or GIF images and PDF documents.')
        if (f.size > maxFileBytes(type.kind)) {
          refuse(c.req.raw, 413, 'FILE_TOO_LARGE', `The file is too large (at most ${Math.round(maxFileBytes(type.kind) / 1024 / 1024)} MB).`)
        }

        const db = getDb(env)
        const max = site.uploads.maxFilesPerUser
        if (max > 0) {
          // reads the user's index rows (up to `max`)
          const [{ n }] = (await db.select({ n: count() }).from(file).where(eq(file.userId, user.id))) as [{ n: number }]
          if (n >= max) refuse(c.req.raw, 409, 'TOO_MANY_FILES', `You can keep at most ${max} files. Delete some first.`)
        }

        const row = {
          id: crypto.randomUUID(),
          userId: user.id,
          kind: type.kind,
          contentType: type.contentType,
          size: f.size,
          name: cleanFileName(f.name),
          createdAt: new Date(),
        }
        await env.FILES!.put(row.id, await f.arrayBuffer(), { httpMetadata: { contentType: type.contentType } })
        try {
          await db.insert(file).values(row)
        } catch (err) {
          await env.FILES!.delete(row.id) // no row → no file
          throw err
        }
        const { userId: _owner, ...out } = row
        return c.json({ ...out, createdAt: row.createdAt.toISOString(), url: fileUrl(row.id) }, 201)
      },
    )

    // the file itself: no D1 read (the address is the R2 key); Cloudflare's edge cache in front
    .get('/:id{[0-9a-f-]{36}}', async (c) => {
      const id = c.req.param('id')
      if (!UUID.test(id)) throw notFound()
      const key = cacheKey(c.req.raw, id)
      const hit = await caches.default.match(key)
      if (hit) return hit
      const obj = await c.env.FILES!.get(id)
      if (!obj) throw notFound()
      const type = obj.httpMetadata?.contentType ?? 'application/octet-stream'
      const headers = new Headers({
        'Content-Type': type,
        'Content-Length': String(obj.size),
        ETag: obj.httpEtag,
        // the address never shows other bytes: a new upload gets a new address
        'Cache-Control': `public, max-age=${site.uploads.cacheSeconds}, immutable`,
        'X-Content-Type-Options': 'nosniff',
        // even if a browser tried to treat it as a page: no scripts, no requests, no forms
        'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
        // other websites can't embed this site's files (they would use its bandwidth)
        'Cross-Origin-Resource-Policy': 'same-origin',
        // images open in the browser; documents are downloaded, never opened as a page of this site
        'Content-Disposition': type.startsWith('image/') ? 'inline' : `attachment; filename="${id}.pdf"`,
      })
      const res = new Response(obj.body, { headers })
      c.executionCtx.waitUntil(caches.default.put(key, res.clone()))
      return res
    })

    // GET / (your files) and DELETE /:id, through the CRUD system
    .route('/', crudRoutes(files))
  return app
}
