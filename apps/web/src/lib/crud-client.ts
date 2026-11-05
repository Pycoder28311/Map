// Reusable React hooks for any CRUD resource (GET/POST/PATCH/DELETE /api/<resource>).
// Your own changes appear immediately: the saved row from the server goes straight into the cache
// (setQueryData) and the lists of that resource refresh (invalidateQueries) — whatever staleTime is.
// staleTime only decides how long changes made by OTHERS (or another tab) can take to show up.
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

export type Page<T> = { items: T[]; nextCursor: string | null }

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: 'include',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (res.status === 204) return undefined as T
  const data = (await res.json().catch(() => null)) as { code?: string; message?: string } | null
  if (!res.ok) throw new ApiError(res.status, data?.code ?? 'ERROR', data?.message ?? `Request failed (${res.status})`)
  return data as T
}

/** Cache keys: everything of a resource starts with ['crud', resource] */
export const crudKeys = {
  all: (resource: string) => ['crud', resource] as const,
  lists: (resource: string) => ['crud', resource, 'list'] as const,
  list: (resource: string, query: Record<string, string>) => ['crud', resource, 'list', query] as const,
  item: (resource: string, id: string) => ['crud', resource, 'item', id] as const,
}

const qs = (query: Record<string, string>) => {
  const s = new URLSearchParams(query).toString()
  return s ? `?${s}` : ''
}

/** How fresh data counts by default (overridable per hook): 30 s */
export const DEFAULT_STALE_TIME = 30_000

type Freshness = { staleTime?: number; enabled?: boolean }

/**
 * A paginated list. `query` = filters / sort (e.g. { projectId, sort: '-createdAt' }).
 * `data.pages.flatMap(p => p.items)` are the rows; `fetchNextPage()` is the "Next / Load more" button.
 */
export function useCrudList<T>(resource: string, query: Record<string, string> = {}, opts: Freshness = {}) {
  return useInfiniteQuery({
    queryKey: crudKeys.list(resource, query),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      request<Page<T>>('GET', `/api/${resource}${qs({ ...query, ...(pageParam ? { cursor: pageParam } : {}) })}`),
    getNextPageParam: (last) => last.nextCursor,
    staleTime: opts.staleTime ?? DEFAULT_STALE_TIME,
    enabled: opts.enabled,
  })
}

/** One row (`include` e.g. 'project,tags') */
export function useCrudItem<T>(resource: string, id: string | undefined, opts: Freshness & { include?: string } = {}) {
  return useQuery({
    queryKey: [...crudKeys.item(resource, id ?? ''), opts.include ?? ''],
    queryFn: () => request<T>('GET', `/api/${resource}/${encodeURIComponent(id!)}${opts.include ? qs({ include: opts.include }) : ''}`),
    enabled: !!id && opts.enabled !== false,
    staleTime: opts.staleTime ?? DEFAULT_STALE_TIME,
  })
}

/** Create: the new row is cached at once, then the lists refresh */
export function useCrudCreate<T extends { id: string }, In = Record<string, unknown>>(resource: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: In) => request<T>('POST', `/api/${resource}`, input),
    onSuccess: (row) => {
      qc.setQueryData([...crudKeys.item(resource, row.id), ''], row)
      return qc.invalidateQueries({ queryKey: crudKeys.lists(resource) })
    },
  })
}

/** Update: the saved row replaces the cached one at once, then the lists refresh */
export function useCrudUpdate<T extends { id: string }, In = Record<string, unknown>>(resource: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: In }) => request<T>('PATCH', `/api/${resource}/${encodeURIComponent(id)}`, data),
    onSuccess: (row) => {
      qc.setQueryData([...crudKeys.item(resource, row.id), ''], row)
      // rows of this item cached with ?include= are refreshed rather than guessed
      qc.invalidateQueries({ queryKey: crudKeys.item(resource, row.id), predicate: (q) => q.queryKey[4] !== '' })
      return qc.invalidateQueries({ queryKey: crudKeys.lists(resource) })
    },
  })
}

/** Remove: the row leaves the cache at once, then the lists refresh */
export function useCrudRemove(resource: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => request<void>('DELETE', `/api/${resource}/${encodeURIComponent(id)}`),
    onSuccess: (_, id) => {
      qc.removeQueries({ queryKey: crudKeys.item(resource, id) })
      return qc.invalidateQueries({ queryKey: crudKeys.lists(resource) })
    },
  })
}
