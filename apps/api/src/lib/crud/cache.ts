// Cloudflare edge cache (Cache API) for PUBLIC resources that opt in with `cache: { maxAge }`.
//
// Only a few STABLE addresses are cached, so a change always knows exactly what to purge:
//   GET /<base>/<id>                  one row, no parameters
//   GET /<base>  and  ?sort=<s>|-<s>  the FIRST page of each list without filters
// Everything else (filters, next pages, ?include=, ?limit=) always reads D1.
//
// Cached copies are computed as an ANONYMOUS visitor (no session), so they are the same for everyone
// and nothing user-specific can leak. After a create / update / remove the affected addresses are
// deleted here at once (this data center) and, when CF_ZONE_ID + CF_PURGE_TOKEN are set, in every
// data center through the Purge API. `maxAge` is the safety net for anything not purged.
//
// The Cache API does nothing on *.workers.dev addresses: there every request is a MISS (reads D1),
// and caching starts by itself on a custom domain.
import type { AnyResource } from './define'

export const CACHE_HEADER = 'X-Cache'

/** The canonical cache key of a list request, or null when this request is never cached */
export function listCacheKey(res: AnyResource, url: URL): string | null {
  if (!res.cache) return null
  const keys = [...url.searchParams.keys()]
  if (keys.some((k) => k !== 'sort') || url.searchParams.getAll('sort').length > 1) return null
  const sort = url.searchParams.get('sort')
  const base = baseOf(url.origin + url.pathname)
  if (sort === null) return base
  if (!unfilteredSorts(res).includes(sort)) return null // invalid sorts → 400 from the list, never cached
  return `${base}?sort=${encodeURIComponent(sort)}`
}

/** The canonical cache key of a one-row request, or null when it is never cached */
export function itemCacheKey(res: AnyResource, url: URL): string | null {
  if (!res.cache || [...url.searchParams.keys()].length > 0) return null
  return url.origin + url.pathname
}

const baseOf = (path: string) => path.replace(/\/+$/, '')

/** Every `sort` value of the lists without filters: "title" (ascending) and "-title" (descending) */
function unfilteredSorts(res: AnyResource): string[] {
  // a fixed-order list (ListSpec `dir`) has one direction only
  return res.meta.lists.filter((l) => !l.filter?.length).flatMap((l) => (l.dir ? [l.dir === 'desc' ? `-${l.sort}` : l.sort] : [l.sort, `-${l.sort}`]))
}

/** The cached addresses a change to one row can affect: that row + the first page of every list */
export function affectedKeys(res: AnyResource, base: string, id: string | null): string[] {
  const b = baseOf(base)
  const lists = [b, ...unfilteredSorts(res).map((s) => `${b}?sort=${encodeURIComponent(s)}`)]
  return [...new Set([...(id ? [`${b}/${encodeURIComponent(id)}`] : []), ...lists])]
}

const keyRequest = (key: string) => new Request(key, { method: 'GET' }) // no headers: cookies never matter

/** A cached copy, marked HIT, or null */
export async function readCache(key: string): Promise<Response | null> {
  const hit = await caches.default.match(keyRequest(key))
  if (!hit) return null
  const res = new Response(hit.body, hit)
  res.headers.set(CACHE_HEADER, 'HIT')
  return res
}

/** Builds the response for `data`, stores a copy (successful answers only), returns it marked MISS */
export async function writeCache(res: AnyResource, key: string, data: unknown): Promise<Response> {
  const { maxAge, browserMaxAge = 0 } = res.cache!
  const response = new Response(JSON.stringify(data), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      // s-maxage: how long Cloudflare keeps it · max-age: how long the visitor's browser may
      'Cache-Control': `public, max-age=${browserMaxAge}, s-maxage=${maxAge}`,
    },
  })
  await caches.default.put(keyRequest(key), response.clone())
  response.headers.set(CACHE_HEADER, 'MISS')
  return response
}

export type PurgeConfig = { zoneId: string; token: string } | null

/** The Purge API accepts a limited number of addresses per call (30 on every plan, as far as known) */
const PURGE_BATCH = 30

/**
 * Removes cached copies of `keys`: right away in this data center, and (in the background) in
 * every data center through the Purge API when it is configured. Failures are logged — the copies
 * then still expire after `maxAge`.
 */
export async function purge(keys: string[], config: PurgeConfig, background: (p: Promise<unknown>) => void) {
  await Promise.all(keys.map((k) => caches.default.delete(keyRequest(k))))
  if (!config) return
  for (let i = 0; i < keys.length; i += PURGE_BATCH) {
    const files = keys.slice(i, i + PURGE_BATCH)
    background(
      fetch(`https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(config.zoneId)}/purge_cache`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ files }),
      }).then(async (r) => {
        if (!r.ok) console.error(`Cache purge failed with status ${r.status}`) // never log the token
        await r.body?.cancel()
      }),
    )
  }
}
