// Uploads (Cloudflare R2), for images and documents. On only when the FILES bucket is bound in
// wrangler.jsonc (`npm run init-site -- --create-bucket`); otherwise every /api/files path is 404.
//
//   POST   /api/files       signed in; multipart form with the file in "file" → 201 UploadedFile
//   GET    /api/files/:key  anyone: the file itself (public by its unguessable key, e.g. <uuid>.jpg)
//   GET    /api/files       signed in: your files (CRUD list)  ·  DELETE /api/files/:id: delete one
//
// Where files are served: with FILES_PUBLIC_URL (a custom domain on the bucket, e.g.
// https://files.example.com) straight from R2 by Cloudflare's CDN — the Worker never runs and the
// browser keeps them a year. Without it (e.g. on workers.dev): GET /api/files/:key, through the
// Worker with the Cache API. The headers below are stored WITH each file, so both ways send them.
//
// Safety: the type comes from the file's first bytes (packages/shared/src/files.ts), never from its
// name or what the browser says; sizes and the per-user count come from site.uploads; files are
// served with a Content-Type of their own type only, nosniff, a sandbox CSP, and documents as a
// download, so an uploaded file can never run as a page of this site.
import { ACCEPTED_TYPES_TEXT, detectFileType, FILE_HEADER_BYTES, FILE_KEY_PATTERN, fileKey, maxFileBytes, site } from '@backendformat/shared'
import type { ErrorCode } from '@map/shared'
import { count, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { getDb } from '../db'
import { file } from '../db/schema'
import { crudRoutes } from '../lib/crud'
import { HttpError, notFound, unauthorized } from '../lib/errors'
import { logRefusal } from '../lib/refusals'
import { loadSession, type AppEnv } from '../middleware/auth'
import { files, urlOf } from '../resources/files'

/** The form around the file (boundary, field name, file name) is small */
const FORM_OVERHEAD = 16 * 1024
const largest = Math.max(site.uploads.imageMaxBytes, site.uploads.documentMaxBytes)

function refuse(req: Request, status: 400 | 409 | 413 | 415, code: ErrorCode, message: string): never {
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
const cacheKey = (req: Request, key: string) => new Request(new URL(`/api/files/${key}`, req.url).toString())

/** The headers stored with a file in R2 (sent by the CDN from the bucket's domain, and by the Worker) */
function storedHeaders(contentType: string, key: string): R2HTTPMetadata {
  return {
    contentType,
    // the address never shows other bytes: a new upload gets a new key
    cacheControl: `public, max-age=${site.cache.filesSeconds}, immutable`,
    // images open in the browser; documents are downloaded, never opened as a page of this site
    contentDisposition: contentType.startsWith('image/') ? 'inline' : `attachment; filename="${key}"`,
  }
}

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
        if (!type) refuse(c.req.raw, 415, 'UNSUPPORTED_FILE_TYPE', ACCEPTED_TYPES_TEXT)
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

        const id = crypto.randomUUID()
        const key = fileKey(id, type.contentType)
        const row = {
          id,
          userId: user.id,
          kind: type.kind,
          contentType: type.contentType,
          size: f.size,
          name: cleanFileName(f.name),
          createdAt: new Date(),
        }
        await env.FILES!.put(key, await f.arrayBuffer(), { httpMetadata: storedHeaders(type.contentType, key) })
        try {
          await db.insert(file).values(row)
        } catch (err) {
          await env.FILES!.delete(key) // no row → no file
          throw err
        }
        const { userId: _owner, ...out } = row
        return c.json({ ...out, createdAt: row.createdAt.toISOString(), key, url: urlOf(env, key) }, 201)
      },
    )

    // the file itself through the Worker (used without FILES_PUBLIC_URL): no D1 read (the address
    // is the R2 key), the Cache API in front
    .get('/:key{[0-9a-f-]{36}\\.[a-z]{3,4}}', async (c) => {
      const key = c.req.param('key')
      if (!FILE_KEY_PATTERN.test(key)) throw notFound()
      const cached = cacheKey(c.req.raw, key)
      const hit = await caches.default.match(cached)
      if (hit) return hit
      const obj = await c.env.FILES!.get(key)
      if (!obj) throw notFound()
      const headers = new Headers({ 'Content-Length': String(obj.size), ETag: obj.httpEtag })
      obj.writeHttpMetadata(headers) // Content-Type, Cache-Control, Content-Disposition (storedHeaders)
      headers.set('X-Content-Type-Options', 'nosniff')
      // even if a browser tried to treat it as a page: no scripts, no requests, no forms
      headers.set('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox")
      // other websites can't embed this site's files (they would use its bandwidth)
      headers.set('Cross-Origin-Resource-Policy', 'same-origin')
      const res = new Response(obj.body, { headers })
      c.executionCtx.waitUntil(caches.default.put(cached, res.clone()))
      return res
    })

    // GET / (your files) and DELETE /:id, through the CRUD system
    .route('/', crudRoutes(files))
  return app
}
