// The ONE function that talks to the CRUD API. Same site only (paths start with /api/), the
// session cookie goes along (credentials: 'include'; JavaScript never sees it), errors become
// ApiError with the server's { code, message }.

// Map (docs/plans/53): one ApiError for the whole app, Map's (lib/api/client.ts: the same status, code and message, plus the
// details of a 400 or a 409), so BackendFormat's error helpers (errors.ts, CrudError, ErrorPage) read Map's requests' errors too
import { ApiError } from '../api/client'
export { ApiError }

export const isApiError = (err: unknown): err is ApiError => err instanceof ApiError

export type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'

export async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
  // a relative /api/ path only: never another website, never a protocol-relative "//host"
  if (!path.startsWith('/api/') || path.startsWith('//')) throw new Error(`request: "${path}" is not an /api/ path`)
  let res: Response
  try {
    res = await fetch(path, {
      method,
      credentials: 'include',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Network error. Check your connection and try again.')
  }
  if (res.status === 204) return undefined as T
  const data = (await res.json().catch(() => null)) as { code?: unknown; message?: unknown } | null
  if (!res.ok) {
    const code = typeof data?.code === 'string' ? data.code : res.status === 429 ? 'TOO_MANY_REQUESTS' : 'ERROR'
    const message = typeof data?.message === 'string' ? data.message : `Request failed (${res.status})`
    throw new ApiError(res.status, code, message)
  }
  return data as T
}

/** ?a=1&b=2 from a query object: undefined is left out, null becomes "null" (the API's "empty") */
export function queryString(query: Record<string, unknown>) {
  const params = new URLSearchParams()
  for (const key of Object.keys(query).sort()) {
    const v = query[key]
    if (v === undefined) continue
    params.set(key, v === null ? 'null' : String(v))
  }
  const s = params.toString()
  return s ? `?${s}` : ''
}
