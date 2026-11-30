import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { site, tableCache } from '@backendformat/shared'
import { resources } from '../../src/resources'
import { z } from 'zod'
import { defineResource } from '../../src/lib/crud'
import { routes } from '../fixtures/app'
import { auditEntry, note, post } from '../fixtures/schema'
import { Client } from '../helpers'
import { anonymous, json, newUser } from './helpers'

type Post = { id: string; title: string; viewer: string }
const X = (r: Response) => r.headers.get('X-Cache')

afterEach(() => vi.restoreAllMocks())

describe('Cache API for tables with cache: { maxAge }', () => {
  it('one row: MISS, then HIT with the same body, public headers, no cookies', async () => {
    const u = await newUser('c1')
    const p = await json<Post>(await u.post('/api/cached-posts', { title: 'hello' }))
    const first = await anonymous().fetch(`/api/cached-posts/${p.id}`)
    expect(X(first)).toBe('MISS')
    expect(first.headers.get('Cache-Control')).toBe('public, max-age=10, s-maxage=60')
    const second = await anonymous().fetch(`/api/cached-posts/${p.id}`)
    expect(X(second)).toBe('HIT')
    expect(await second.json()).toEqual(await first.json())
    expect(second.headers.getSetCookie()).toEqual([])
  })

  it('cached copies are built as an anonymous visitor, even when a signed-in user asks first', async () => {
    const u = await newUser('c2')
    const p = await json<Post>(await u.post('/api/cached-posts', { title: 'who' }))
    const mine = await u.fetch(`/api/cached-posts/${p.id}`)
    expect((await json<Post>(mine)).viewer).toBe('anonymous')
    expect((await json<Post>(await anonymous().fetch(`/api/cached-posts/${p.id}`))).viewer).toBe('anonymous')
  })

  it('only stable addresses are cached: filters, next pages, limits and includes always read the database', async () => {
    const u = await newUser('c3')
    await u.post('/api/cached-posts', { title: 'list' })
    expect(X(await anonymous().fetch('/api/cached-posts'))).toBe('MISS')
    expect(X(await anonymous().fetch('/api/cached-posts'))).toBe('HIT')
    expect(X(await anonymous().fetch('/api/cached-posts?sort=createdAt'))).not.toBeNull() // its own copy
    for (const q of ['?limit=5', '?cursor=abc', '?sort=createdAt&limit=2']) {
      const r = await anonymous().fetch(`/api/cached-posts${q}`)
      expect(X(r), q).toBeNull()
      expect(r.headers.get('Cache-Control'), q).toBe('no-store')
    }
    expect(X(await anonymous().fetch('/api/cached-posts?sort=nope'))).toBeNull() // 400, never cached
  })

  it('a change purges ONLY that row and the first list pages; other rows stay cached', async () => {
    const u = await newUser('c4')
    const a = await json<Post>(await u.post('/api/cached-posts', { title: 'A' }))
    const b = await json<Post>(await u.post('/api/cached-posts', { title: 'B' }))
    for (const path of [`/api/cached-posts/${a.id}`, `/api/cached-posts/${b.id}`, '/api/cached-posts']) {
      await anonymous().fetch(path)
      expect(X(await anonymous().fetch(path)), path).toBe('HIT')
    }
    expect((await u.fetch(`/api/cached-posts/${a.id}`, { method: 'PATCH', json: { title: 'A2' } })).status).toBe(200)

    const freshA = await anonymous().fetch(`/api/cached-posts/${a.id}`)
    expect(X(freshA)).toBe('MISS')
    expect((await json<Post>(freshA)).title).toBe('A2') // the change is visible immediately
    expect(X(await anonymous().fetch(`/api/cached-posts/${b.id}`))).toBe('HIT') // untouched row: still cached
    const list = await anonymous().fetch('/api/cached-posts')
    expect(X(list)).toBe('MISS')
    expect((await json<{ items: Post[] }>(list)).items.map((p) => p.title)).toContain('A2')
  })

  it('create and delete purge the lists; a deleted row is gone at once; errors are never cached', async () => {
    const u = await newUser('c5')
    await anonymous().fetch('/api/cached-posts')
    const p = await json<Post>(await u.post('/api/cached-posts', { title: 'new' }))
    const afterCreate = await anonymous().fetch('/api/cached-posts')
    expect(X(afterCreate)).toBe('MISS')
    expect((await json<{ items: Post[] }>(afterCreate)).items.map((x) => x.id)).toContain(p.id)

    await anonymous().fetch(`/api/cached-posts/${p.id}`)
    expect((await u.fetch(`/api/cached-posts/${p.id}`, { method: 'DELETE' })).status).toBe(204)
    const gone = await anonymous().fetch(`/api/cached-posts/${p.id}`)
    expect(gone.status).toBe(404)
    expect(X(gone)).toBeNull()
    expect((await anonymous().fetch(`/api/cached-posts/${p.id}`)).status).toBe(404)
  })

  it('a refused change (not the owner) purges nothing and changes nothing', async () => {
    const owner = await newUser('c6')
    const other = await newUser('c7')
    const p = await json<Post>(await owner.post('/api/cached-posts', { title: 'keep' }))
    await anonymous().fetch(`/api/cached-posts/${p.id}`)
    expect((await other.fetch(`/api/cached-posts/${p.id}`, { method: 'PATCH', json: { title: 'hacked' } })).status).toBe(404)
    const r = await anonymous().fetch(`/api/cached-posts/${p.id}`)
    expect(X(r)).toBe('HIT')
    expect((await json<Post>(r)).title).toBe('keep')
  })
})

describe('private data is never cached', () => {
  it('owner tables answer no-store and never use the shared cache', async () => {
    const u = await newUser('c8')
    const n = await json<{ id: string }>(await u.post('/api/notes', { title: 'secret' }))
    for (const path of ['/api/notes', `/api/notes/${n.id}`]) {
      const r = await u.fetch(path)
      expect(r.headers.get('Cache-Control'), path).toBe('no-store')
      expect(X(r), path).toBeNull()
    }
  })

  it('cache can only be switched on for public tables', () => {
    const s = z.object({ title: z.string() }).strict()
    const m = z.object({ message: z.string() }).strict()
    expect(() =>
      defineResource({ name: 'x', table: note, access: 'owner', operations: ['list'], create: s, update: s, columns: { id: note.id }, cache: { maxAge: 60 } }),
    ).toThrow(/only for public tables/)
    expect(() =>
      defineResource({ name: 'y', table: auditEntry, access: 'admin', operations: ['list'], create: m, update: m, columns: { id: auditEntry.id }, cache: { maxAge: 60 } }),
    ).toThrow(/only for public tables/)
    expect(() =>
      defineResource({ name: 'z', table: post, access: 'public-owner', operations: ['list'], create: s, update: s, columns: { id: post.id }, cache: { maxAge: 0 } }),
    ).toThrow(/maxAge/)
    expect(() =>
      defineResource({ name: 'w', table: note, access: 'owner', operations: ['list'], create: s, update: s, columns: { id: note.id }, cache: true }),
    ).toThrow(/only for public tables/)
  })

  it('packages/shared/src/caching.ts decides per table: edge only for public tables', () => {
    const s = z.object({ title: z.string() }).strict()
    tableCache['tc-public'] = 'edge'
    tableCache['tc-tuned'] = { mode: 'edge', edgeSeconds: 600, browserSeconds: 30 }
    tableCache['tc-private'] = 'edge'
    tableCache['tc-react'] = 'react'
    try {
      const def = (name: string, access: 'public-owner' | 'owner') =>
        defineResource({ name, table: access === 'owner' ? note : post, access, operations: ['list'], create: s, update: s, columns: { id: access === 'owner' ? note.id : post.id } })
      expect(def('tc-public', 'public-owner').cache).toEqual({ maxAge: site.cache.edgeSeconds, browserMaxAge: 0 })
      expect(def('tc-tuned', 'public-owner').cache).toEqual({ maxAge: 600, browserMaxAge: 30 })
      expect(def('tc-react', 'public-owner').cache).toBeUndefined()
      expect(def('tc-unlisted', 'public-owner').cache).toBeUndefined() // default: 'react'
      expect(() => def('tc-private', 'owner')).toThrow(/only for public tables/)
    } finally {
      for (const k of ['tc-public', 'tc-tuned', 'tc-private', 'tc-react']) delete tableCache[k]
    }
  })

  it('every table named in caching.ts exists (a typo would silently cache nothing)', () => {
    const names = new Set(resources.map((r) => r.name))
    for (const name of Object.keys(tableCache)) expect(names, `caching.ts: "${name}"`).toContain(name)
  })

  it('cache: true = site.cache.edgeSeconds at Cloudflare, nothing in the browser', () => {
    const s = z.object({ title: z.string() }).strict()
    const res = defineResource({ name: 'v', table: post, access: 'public-owner', operations: ['list'], create: s, update: s, columns: { id: post.id }, cache: true })
    expect(res.cache).toEqual({ maxAge: site.cache.edgeSeconds, browserMaxAge: 0 })
    expect(site.cache.edgeSeconds).toBe(3600)
  })
})

describe('Purge API (every data center)', () => {
  const withPurge = { ...env, CF_ZONE_ID: 'zone123', CF_PURGE_TOKEN: 'purge-token' }

  it('after a change, calls the Purge API with exactly the affected addresses', async () => {
    const calls: { url: string; auth: string | null; files: string[] }[] = []
    const realFetch = globalThis.fetch
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url.startsWith('https://api.cloudflare.com/')) {
        calls.push({ url, auth: new Headers(init?.headers).get('Authorization'), files: JSON.parse(String(init?.body)).files })
        return Response.json({ success: true })
      }
      return realFetch(input, init)
    })
    const ctxs: ExecutionContext[] = []
    const c = new Client(undefined, (r) => {
      const ctx = createExecutionContext()
      ctxs.push(ctx)
      return routes.fetch(r, withPurge, ctx)
    })
    await c.signUp(`purge-${crypto.randomUUID().slice(0, 6)}@example.com`)
    const p = await json<Post>(await c.post('/api/cached-posts', { title: 'x' }))
    await c.fetch(`/api/cached-posts/${p.id}`, { method: 'PATCH', json: { title: 'y' } })
    await Promise.all(ctxs.map((x) => waitOnExecutionContext(x)))

    const patch = calls.at(-1)!
    expect(patch.url).toBe('https://api.cloudflare.com/client/v4/zones/zone123/purge_cache')
    expect(patch.auth).toBe('Bearer purge-token')
    expect(patch.files).toEqual([
      `http://localhost:8787/api/cached-posts/${p.id}`,
      'http://localhost:8787/api/cached-posts',
      'http://localhost:8787/api/cached-posts?sort=createdAt',
      'http://localhost:8787/api/cached-posts?sort=-createdAt',
    ])
    expect(calls.length).toBe(2) // one for the create (lists only), one for the update
  })

  it('without CF_ZONE_ID + CF_PURGE_TOKEN nothing is sent (the copy still expires after maxAge)', async () => {
    const spy = vi.spyOn(globalThis, 'fetch')
    const u = await newUser('c9')
    const p = await json<Post>(await u.post('/api/cached-posts', { title: 'x' }))
    await u.fetch(`/api/cached-posts/${p.id}`, { method: 'PATCH', json: { title: 'y' } })
    expect(spy.mock.calls.some(([i]) => String(typeof i === 'string' ? i : (i as Request).url).includes('api.cloudflare.com'))).toBe(false)
  })
})

describe('what a HIT saves', () => {
  it('a cached answer reads nothing from D1 (and does not even load the session)', async () => {
    const { measuredD1 } = await import('../../src/lib/crud/stats')
    let queries = 0
    const measured = { ...env, DB: measuredD1(env.DB, () => queries++) }
    const u = await newUser('c10')
    const p = await json<Post>(await u.post('/api/cached-posts', { title: 'count' }))
    const visitor = new Client(undefined, (r) => routes.fetch(r, measured, createExecutionContext()))
    queries = 0
    expect(X(await visitor.fetch(`/api/cached-posts/${p.id}`))).toBe('MISS')
    const missQueries = queries
    queries = 0
    expect(X(await visitor.fetch(`/api/cached-posts/${p.id}`))).toBe('HIT')
    expect(missQueries).toBeGreaterThan(0)
    expect(queries).toBe(0)
  })
})
