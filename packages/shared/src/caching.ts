// HOW EACH TABLE IS CACHED: one line per table, read by the API (Cloudflare's cache) and by the
// website (React's cache). A table not listed here gets the default: 'react'. Docs: docs/crud.md, Caching.
//
//   'react' — only the website's memory: fresh for site.cache.staleSeconds (5 min), then asked again.
//             For private tables and for public ones that change often. (Default.)
//   'edge'  — ALSO Cloudflare's cache (one copy for every visitor, 0 database reads), kept
//             site.cache.edgeSeconds (1 hour) and deleted at once by every change to the table.
//             ONLY for public tables (public-read / public-owner) that are read a lot and change
//             rarely: anything else stops the API at startup.
//   'live'  — always asked again when a page shows it (still shown from memory while it loads).
//             For data that must be current: stock, bookings, prices.
//
// Or fine-tune one table: { mode: 'edge', edgeSeconds: 600, browserSeconds: 30, staleSeconds: 60 }
//   edgeSeconds: Cloudflare keeps it · browserSeconds: the visitor's browser too (can't be purged:
//   keep it short) · staleSeconds: React counts it fresh.
//
// The key is the table's name in the API (defineResource({ name }) and crudClient('name')).
import { site } from './site'

export type CacheMode = 'react' | 'edge' | 'live'
export type TableCache = CacheMode | { mode: CacheMode; edgeSeconds?: number; browserSeconds?: number; staleSeconds?: number }

export const tableCache: Record<string, TableCache> = {
  // products: 'edge',     // public catalogue: Cloudflare 1 hour + React 5 min
  // categories: 'edge',
  // orders: 'react',      // private: React 5 min (the default, listing it is optional)
  // stock: 'live',        // always current
}

/** The resolved settings of a table: what the API and the website use */
export function cacheOf(table: string): {
  mode: CacheMode
  /** Cloudflare's cache (Cache API), or null when the table isn't cached there */
  edge: { maxAge: number; browserMaxAge: number } | null
  /** React: milliseconds the data counts as fresh */
  staleMs: number
} {
  const entry = tableCache[table] ?? 'react'
  const c = typeof entry === 'string' ? { mode: entry } : entry
  const staleSeconds = c.staleSeconds ?? (c.mode === 'live' ? 0 : site.cache.staleSeconds)
  return {
    mode: c.mode,
    edge: c.mode === 'edge' ? { maxAge: c.edgeSeconds ?? site.cache.edgeSeconds, browserMaxAge: c.browserSeconds ?? 0 } : null,
    staleMs: staleSeconds * 1000,
  }
}
