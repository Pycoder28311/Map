// A tiny in-memory copy of the CRUD API contract (docs/crud.md), installed as `fetch`.
// Each test gets its own; every request is recorded so tests can check method, URL and body.
import { vi } from 'vitest'

type Row = { id: string } & Record<string, unknown>
export type Call = { method: string; url: string; path: string; query: Record<string, string>; body: unknown; credentials?: RequestCredentials }

export function fakeApi() {
  const tables = new Map<string, Row[]>()
  const calls: Call[] = []
  const failures: { match: (c: Call) => boolean; status: number; code: string; message: string }[] = []
  let delay: Promise<void> | null = null
  let seq = 0

  const table = (name: string) => {
    if (!tables.has(name)) tables.set(name, [])
    return tables.get(name)!
  }

  const json = (status: number, data: unknown) =>
    new Response(status === 204 ? null : JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })

  const fetch = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input), 'http://localhost')
    const call: Call = {
      method: init.method ?? 'GET',
      url: url.pathname + url.search,
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      body: init.body ? JSON.parse(String(init.body)) : undefined,
      credentials: init.credentials,
    }
    calls.push(call)
    if (delay) await delay
    const fail = failures.findIndex((f) => f.match(call))
    if (fail >= 0) {
      const f = failures.splice(fail, 1)[0]!
      return json(f.status, { code: f.code, message: f.message })
    }
    // /api/<name>, /api/<name>/<id>, /api/<name>/<id>/<relation>, with optional /admin
    const parts = url.pathname.replace(/^\/api\/(admin\/)?/, '').split('/').map(decodeURIComponent)
    const name = (url.pathname.startsWith('/api/admin/') ? 'admin:' : '') + parts[0]
    const rows = table(name)
    const [, id, relation] = parts
    if (relation) {
      const children = table(relation).filter((r) => r.parentId === id)
      return json(200, { items: children, nextCursor: null })
    }
    if (!id) {
      if (call.method === 'POST') {
        const row = { id: `id-${++seq}`, ...(call.body as object) }
        rows.unshift(row)
        return json(201, row)
      }
      const limit = Number(call.query.limit ?? 2)
      const start = call.query.cursor ? rows.findIndex((r) => r.id === call.query.cursor) + 1 : 0
      const filtered = rows.filter((r) => Object.entries(call.query).every(([k, v]) => ['limit', 'cursor', 'sort', 'include'].includes(k) || String(r[k]) === v))
      const items = filtered.slice(start, start + limit)
      const more = start + limit < filtered.length
      return json(200, { items, nextCursor: more ? items[items.length - 1]!.id : null })
    }
    const i = rows.findIndex((r) => r.id === id)
    if (i < 0) return json(404, { code: 'NOT_FOUND', message: 'Not found.' })
    if (call.method === 'GET') return json(200, rows[i])
    if (call.method === 'PATCH') {
      rows[i] = { ...rows[i]!, ...(call.body as object) }
      return json(200, rows[i])
    }
    if (call.method === 'DELETE') {
      rows.splice(i, 1)
      return json(204, null)
    }
    return json(405, { code: 'ERROR', message: 'no' })
  })

  vi.stubGlobal('fetch', fetch)

  return {
    fetch,
    calls,
    /** Rows of a table (admin tables: 'admin:<name>'), newest first */
    rows: table,
    seed(name: string, rows: Row[]) {
      table(name).push(...rows)
    },
    /** The next request matching `match` gets this error */
    fail(match: (c: Call) => boolean, status: number, code: string, message = code) {
      failures.push({ match, status, code, message })
    },
    /** Holds every answer until the returned function is called */
    hold() {
      let release!: () => void
      delay = new Promise((r) => (release = r))
      return () => {
        delay = null
        release()
      }
    },
  }
}
