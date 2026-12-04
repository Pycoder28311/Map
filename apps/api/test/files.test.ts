import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test'
import { maxFileBytes, site } from '@backendformat/shared'
import { describe, expect, it } from 'vitest'
import worker from '../src/index'
import { cleanFileName } from '../src/routes/files'
import { Client, STRONG_PASSWORD } from './helpers'

// Uploads (src/routes/files.ts) with a local R2 bucket (vitest.config.ts → r2Buckets). The cases follow site.uploads: a site that
// takes no documents (documentMaxBytes 0) or has no per-user limit (maxFilesPerUser 0) skips those, and checks PDFs are refused

const documents = maxFileBytes('document') > 0

const uniqueEmail = (name: string) => `${name}-${crypto.randomUUID().slice(0, 8)}@example.com`
const handlerFor = (e: typeof env) => async (req: Request) => {
  const ctx = createExecutionContext()
  const res = await worker.fetch(req, e, ctx)
  await waitOnExecutionContext(ctx)
  return res
}

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82, 1, 2, 3])
const PDF = new TextEncoder().encode('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n')
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
const HTML = new TextEncoder().encode('<!doctype html><script>alert(1)</script>')

async function user(name = 'up', e: typeof env = env) {
  const c = new Client(undefined, handlerFor(e))
  expect((await c.signUp(uniqueEmail(name))).status).toBe(200)
  return c
}
/** Uploads bytes as a browser form would, with any name and claimed type */
function upload(c: Client, bytes: Uint8Array, name: string, type = 'application/octet-stream') {
  const form = new FormData()
  form.append('file', new File([bytes], name, { type }))
  return c.fetch('/api/files', { method: 'POST', body: form })
}
type Uploaded = { id: string; key: string; url: string; kind: string; contentType: string; size: number; name: string }
/** The path part of a file's address (tests send requests to the local Worker) */
const path = (f: Uploaded) => new URL(f.url).pathname

describe('uploads', () => {
  it('an image: stored, then served to anyone with safe headers and no D1 read', async () => {
    const c = await user()
    const res = await upload(c, PNG, 'C:\\photos\\me<1>.png', 'image/png')
    expect(res.status).toBe(201)
    const f = (await res.json()) as Uploaded
    expect(f).toMatchObject({ kind: 'image', contentType: 'image/png', size: PNG.length, name: 'me1.png', key: `${f.id}.png` })
    expect(f.url).toBe(`http://localhost:8787/api/files/${f.id}.png`) // no FILES_PUBLIC_URL: through the Worker

    const got = await new Client().fetch(path(f)) // signed out
    expect(got.status).toBe(200)
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(PNG)
    expect(got.headers.get('content-type')).toBe('image/png')
    expect(got.headers.get('x-content-type-options')).toBe('nosniff')
    expect(got.headers.get('content-security-policy')).toContain('sandbox')
    expect(got.headers.get('cache-control')).toContain(`max-age=${site.cache.filesSeconds}`)
    expect(got.headers.get('content-disposition')).toBe('inline')
  })

  it.skipIf(!documents)('the type comes from the bytes, never from the name: a PDF named .png is a document, downloaded', async () => {
    const c = await user()
    const f = (await (await upload(c, PDF, 'not-really.png', 'image/png')).json()) as Uploaded
    expect(f).toMatchObject({ kind: 'document', contentType: 'application/pdf', key: `${f.id}.pdf` })
    const got = await new Client().fetch(path(f))
    expect(got.headers.get('content-type')).toBe('application/pdf')
    expect(got.headers.get('content-disposition')).toMatch(/^attachment/)
  })

  it('refuses SVG, HTML and other types, empty files, too large files, and anonymous or cross-site uploads', async () => {
    const c = await user()
    expect((await upload(c, SVG, 'x.svg', 'image/svg+xml')).status).toBe(415)
    expect((await upload(c, HTML, 'x.png', 'image/png')).status).toBe(415)
    expect((await upload(c, new Uint8Array(), 'x.png')).status).toBe(400)
    const big = new Uint8Array(site.uploads.imageMaxBytes + 1)
    big.set(PNG)
    expect((await upload(c, big, 'big.png')).status).toBe(413)
    expect((await upload(new Client(), PNG, 'x.png')).status).toBe(401)
    const form = new FormData()
    form.append('file', new File([PNG], 'x.png'))
    expect((await c.fetch('/api/files', { method: 'POST', body: form, headers: { origin: 'https://evil.example' } })).status).toBe(403)
  })

  it('lists only your own files; only the owner deletes, and the bytes go too', async () => {
    const owner = await user('owner')
    const other = await user('other')
    const f = (await (await upload(owner, PNG, 'mine.png')).json()) as Uploaded
    const list = (await (await owner.fetch('/api/files')).json()) as { items: Uploaded[] }
    expect(list.items.map((i) => i.id)).toContain(f.id)
    expect(list.items.find((i) => i.id === f.id)).toMatchObject({ key: f.key, url: f.url })
    expect(((await (await other.fetch('/api/files')).json()) as { items: Uploaded[] }).items).toEqual([])

    expect((await other.fetch(`/api/files/${f.id}`, { method: 'DELETE' })).status).toBe(404)
    expect((await owner.fetch(`/api/files/${f.id}`, { method: 'DELETE' })).status).toBe(204)
    expect(await env.FILES!.get(f.key)).toBeNull()
    expect((await new Client().fetch(path(f))).status).toBe(404)
  })

  it.skipIf((site.uploads.maxFilesPerUser as number) === 0)(`at most site.uploads.maxFilesPerUser (${site.uploads.maxFilesPerUser}) files per user`, async () => {
    const c = await user('many')
    const userId = await c.userId()
    const stmt = env.DB.prepare("INSERT INTO file (id, user_id, kind, content_type, size, name, created_at) VALUES (?, ?, 'image', 'image/png', 1, 'x', ?)")
    await env.DB.batch(Array.from({ length: site.uploads.maxFilesPerUser }, (_, i) => stmt.bind(crypto.randomUUID(), userId, i)))
    const res = await upload(c, PNG, 'one-more.png')
    expect(res.status).toBe(409)
    expect(((await res.json()) as { code: string }).code).toBe('TOO_MANY_FILES')
  })

  it("deleting the account deletes the user's files from R2", async () => {
    const c = await user('leaving')
    const f = (await (await upload(c, PNG, 'x.png')).json()) as Uploaded
    expect(await env.FILES!.head(f.key)).not.toBeNull()
    expect((await c.post('/api/auth/delete-user', { password: STRONG_PASSWORD })).status).toBe(200)
    expect(await env.FILES!.head(f.key)).toBeNull()
    expect(await env.DB.prepare('SELECT 1 FROM file WHERE id = ?').bind(f.id).first()).toBeNull()
  })

  it('without the FILES bucket every /api/files path is 404', async () => {
    const off = { ...env, FILES: undefined } as typeof env
    const c = await user('off', off)
    expect((await upload(c, PNG, 'x.png')).status).toBe(404)
    expect((await c.fetch('/api/files')).status).toBe(404)
    expect((await c.fetch(`/api/files/${crypto.randomUUID()}.png`)).status).toBe(404)
  })

  it('with FILES_PUBLIC_URL: addresses on the bucket\'s domain (CDN), headers stored with the file, pages may show its images', async () => {
    const cdn = { ...env, FILES_PUBLIC_URL: 'https://files.example.com/' } as typeof env
    const c = await user('cdn', cdn)
    const f = (await (await upload(c, PNG, 'x.png')).json()) as Uploaded
    expect(f.url).toBe(`https://files.example.com/${f.id}.png`)
    // what R2 sends from its custom domain: the headers stored with the object
    const obj = await env.FILES!.head(f.key)
    expect(obj?.httpMetadata).toMatchObject({ contentType: 'image/png', contentDisposition: 'inline', cacheControl: `public, max-age=${site.cache.filesSeconds}, immutable` })
    if (documents) {
      const pdf = (await (await upload(c, PDF, 'y.pdf')).json()) as Uploaded
      expect((await env.FILES!.head(pdf.key))?.httpMetadata?.contentDisposition).toMatch(/^attachment/)
    }
    // the page's Content-Security-Policy allows images from that domain
    const page = await new Client(undefined, handlerFor(cdn)).fetch('/')
    expect(page.headers.get('content-security-policy')).toMatch(/img-src [^;]*https:\/\/files\.example\.com/)
  })

  it.skipIf(documents)('a site that takes no documents refuses a PDF (415), whatever its name', async () => {
    const c = await user('nopdf')
    const res = await upload(c, PDF, 'paper.png', 'image/png')
    expect(res.status).toBe(415)
    expect(await res.json()).toMatchObject({ code: 'UNSUPPORTED_FILE_TYPE' })
  })

  it('cleans file names', () => {
    expect(cleanFileName('../../etc/passwd')).toBe('passwd')
    expect(cleanFileName('a\u0000b"c.pdf')).toBe('abc.pdf')
    expect(cleanFileName('   ')).toBe('file')
    expect(cleanFileName('x'.repeat(300))).toHaveLength(120)
  })
})
