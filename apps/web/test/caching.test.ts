import { cacheOf, site, tableCache } from '@backendformat/shared'
import { afterEach, describe, expect, it } from 'vitest'

// packages/shared/src/caching.ts: one line per table, read by the API and by crudClient
describe('cacheOf (caching.ts)', () => {
  afterEach(() => {
    for (const k of ['c-edge', 'c-live', 'c-tuned']) delete tableCache[k]
  })

  it('a table not listed: React only, fresh site.cache.staleSeconds', () => {
    expect(cacheOf('anything')).toEqual({ mode: 'react', edge: null, staleMs: site.cache.staleSeconds * 1000 })
  })

  it("'edge', 'live' and fine-tuned entries", () => {
    tableCache['c-edge'] = 'edge'
    tableCache['c-live'] = 'live'
    tableCache['c-tuned'] = { mode: 'edge', edgeSeconds: 600, staleSeconds: 60 }
    expect(cacheOf('c-edge')).toEqual({ mode: 'edge', edge: { maxAge: site.cache.edgeSeconds, browserMaxAge: 0 }, staleMs: site.cache.staleSeconds * 1000 })
    expect(cacheOf('c-live')).toEqual({ mode: 'live', edge: null, staleMs: 0 })
    expect(cacheOf('c-tuned')).toEqual({ mode: 'edge', edge: { maxAge: 600, browserMaxAge: 0 }, staleMs: 60_000 })
  })
})
