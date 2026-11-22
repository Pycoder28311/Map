// crudClient(): the whole frontend data layer of one CRUD table (docs/crud.md), in one line.
// Hooks for list / one row / children / create / update / remove, with the cache rules:
// - your own changes show at once (the saved row goes into the cache, lists refresh);
// - `staleTime` only limits how long changes made by OTHERS take to appear;
// - `{ optimistic: true }` on update/remove changes the screen before the answer (undone on error).
// Display and convenience only: the server checks every request (docs/crud-frontend.md).
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { queryClient as appQueryClient } from '../query'
import { crudKeys, includeKey, type CrudBase } from './keys'
import { patchRow, removeRow, restore, type Snapshot } from './optimistic'
import { queryString, request } from './request'

export type Page<T> = { items: T[]; nextCursor: string | null }

/** Filter values as the API reads them: equality only; null = "empty" */
export type FilterValue = string | number | boolean | null | undefined
export type ListQuery<F> = { sort?: string; limit?: number } & F

/** What every list-like hook returns, so the list components work with all of them */
export type ListResult<T> = {
  rows: T[]
  isPending: boolean
  isError: boolean
  error: unknown
  hasNextPage: boolean
  isFetchingNextPage: boolean
  fetchNextPage: () => unknown
  refetch: () => unknown
}

export const DEFAULT_STALE_TIME = 30_000
const NAME = /^[a-z0-9-]+$/

type Freshness = { staleTime?: number; enabled?: boolean }
type Callbacks<T> = { onSuccess?: (result: T) => void; onError?: (err: unknown) => void }

export type CrudClientOptions = {
  /** Admin-only table: served at /api/admin/<name> */
  admin?: boolean
  /** Other tables whose cached lists and rows refresh after a change here */
  invalidates?: readonly string[]
  /** Default freshness for this table (ms) */
  staleTime?: number
}

type NoFilters = Record<never, FilterValue>
type NoRelations = Record<never, unknown>

/** The query as strings, in a stable order (part of the cache key) */
function normalize(query: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const key of Object.keys(query).sort()) {
    const v = query[key]
    if (v !== undefined) out[key] = v === null ? 'null' : String(v)
  }
  return out
}

/**
 * @typeParam Row       a row as GET /:id returns it
 * @typeParam Create    the create body (z.input of the shared create schema)
 * @typeParam Update    the update body
 * @typeParam Filters   the filter fields of the table's declared lists
 * @typeParam Includes  the relations ?include= can add, e.g. { project: Project | null; tags: Tag[] }
 * @typeParam Children  rows of each one-to-many relation (GET /:id/<relation>), e.g. { notes: Note }
 */
export function crudClient<
  Row extends { id: string },
  Create = Record<string, unknown>,
  Update = Partial<Create>,
  Filters extends Record<string, FilterValue> = NoFilters,
  Includes = NoRelations,
  Children extends Record<string, { id: string }> = Record<never, { id: string }>,
>(name: string, options: CrudClientOptions = {}) {
  if (!NAME.test(name)) throw new Error(`crudClient: "${name}" is not a valid table name`)
  const base: CrudBase = options.admin ? 'admin' : 'api'
  const url = options.admin ? `/api/admin/${name}` : `/api/${name}`
  const rowUrl = (id: string) => `${url}/${encodeURIComponent(id)}`
  const staleTime = options.staleTime ?? DEFAULT_STALE_TIME
  type Inc = keyof Includes & string
  type WithInc<K extends Inc> = Row & Pick<Includes, K>

  /** After a change: this table's lists, and every table in `invalidates` */
  const refreshAfterChange = (qc: QueryClient) =>
    Promise.all([
      qc.invalidateQueries({ queryKey: crudKeys.lists(base, name) }),
      ...(options.invalidates ?? []).map((other) =>
        qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'crud' && q.queryKey[2] === other }),
      ),
    ])

  const itemQuery = (id: string, include: string) => ({
    queryKey: crudKeys.itemWith(base, name, id, include),
    queryFn: () => request<Row>('GET', rowUrl(id) + queryString(include ? { include } : {})),
    staleTime,
  })

  /** A paginated list: `rows` (all loaded pages), `fetchNextPage()` = "Load more" */
  function useList<K extends Inc = never>(
    query: ListQuery<Filters> = {} as ListQuery<Filters>,
    opts: Freshness & { include?: readonly K[]; refetchInterval?: number } = {},
  ) {
    const q = normalize(query)
    const include = includeKey(opts.include)
    const result = useInfiniteQuery({
      queryKey: crudKeys.list(base, name, q, include),
      initialPageParam: null as string | null,
      queryFn: ({ pageParam }) =>
        request<Page<WithInc<K>>>('GET', url + queryString({ ...q, ...(include ? { include } : {}), ...(pageParam ? { cursor: pageParam } : {}) })),
      getNextPageParam: (last) => last.nextCursor,
      staleTime: opts.staleTime ?? staleTime,
      enabled: opts.enabled,
      refetchInterval: opts.refetchInterval,
    })
    const rows = useMemo(() => result.data?.pages.flatMap((p) => p.items) ?? [], [result.data])
    return { ...result, rows } satisfies ListResult<WithInc<K>>
  }

  /** One row; `include` adds relations */
  function useItem<K extends Inc = never>(id: string | undefined, opts: Freshness & { include?: readonly K[] } = {}) {
    const include = includeKey(opts.include)
    return useQuery({
      ...itemQuery(id ?? '', include),
      queryFn: () => request<WithInc<K>>('GET', rowUrl(id!) + queryString(include ? { include } : {})),
      enabled: !!id && opts.enabled !== false,
      staleTime: opts.staleTime ?? staleTime,
    })
  }

  /** The rows of a one-to-many relation of one row: GET /<name>/:id/<relation> (paginated) */
  function useChildren<R extends keyof Children & string>(
    id: string | undefined,
    relation: R,
    query: { sort?: string; limit?: number } = {},
    opts: Freshness = {},
  ) {
    const q = normalize(query)
    const result = useInfiniteQuery({
      queryKey: crudKeys.child(base, name, id ?? '', relation, q),
      initialPageParam: null as string | null,
      queryFn: ({ pageParam }) =>
        request<Page<Children[R]>>('GET', `${rowUrl(id!)}/${encodeURIComponent(relation)}${queryString({ ...q, ...(pageParam ? { cursor: pageParam } : {}) })}`),
      getNextPageParam: (last) => last.nextCursor,
      enabled: !!id && opts.enabled !== false,
      staleTime: opts.staleTime ?? staleTime,
    })
    const rows = useMemo(() => result.data?.pages.flatMap((p) => p.items) ?? [], [result.data])
    return { ...result, rows } satisfies ListResult<Children[R]>
  }

  /** Create: the new row is cached at once, then the lists refresh */
  function useCreate(opts: Callbacks<Row> = {}) {
    const qc = useQueryClient()
    return useMutation({
      mutationFn: (input: Create) => request<Row>('POST', url, input),
      onSuccess: async (row) => {
        qc.setQueryData(crudKeys.itemWith(base, name, row.id, ''), row)
        await refreshAfterChange(qc)
        opts.onSuccess?.(row)
      },
      onError: (err) => opts.onError?.(err),
    })
  }

  /** Update: the saved row replaces the cached one; copies with ?include= and the lists refresh */
  function useUpdate(opts: Callbacks<Row> & { optimistic?: boolean } = {}) {
    const qc = useQueryClient()
    return useMutation<Row, unknown, { id: string; data: Update }, Snapshot | undefined>({
      mutationFn: ({ id, data }) => request<Row>('PATCH', rowUrl(id), data),
      onMutate: async ({ id, data }) => {
        if (!opts.optimistic) return undefined
        await qc.cancelQueries({ queryKey: crudKeys.all(base, name) })
        return patchRow(qc, crudKeys.all(base, name), id, data as Record<string, unknown>)
      },
      onError: (err, _vars, snap) => {
        restore(qc, snap)
        opts.onError?.(err)
      },
      onSuccess: async (row) => {
        qc.setQueryData(crudKeys.itemWith(base, name, row.id, ''), row)
        await Promise.all([
          qc.invalidateQueries({ queryKey: crudKeys.item(base, name, row.id), predicate: (q) => q.queryKey[5] !== '' }),
          refreshAfterChange(qc),
        ])
        opts.onSuccess?.(row)
      },
    })
  }

  /** Remove: the row leaves the cache, then the lists refresh */
  function useRemove(opts: Callbacks<void> & { optimistic?: boolean } = {}) {
    const qc = useQueryClient()
    return useMutation<void, unknown, string, Snapshot | undefined>({
      mutationFn: (id) => request<void>('DELETE', rowUrl(id)),
      onMutate: async (id) => {
        if (!opts.optimistic) return undefined
        await qc.cancelQueries({ queryKey: crudKeys.lists(base, name) })
        return removeRow(qc, crudKeys.lists(base, name), id)
      },
      onError: (err, _id, snap) => {
        restore(qc, snap)
        opts.onError?.(err)
      },
      onSuccess: async (_void, id) => {
        qc.removeQueries({ queryKey: crudKeys.item(base, name, id) })
        await refreshAfterChange(qc)
        opts.onSuccess?.()
      },
    })
  }

  return {
    name,
    base,
    url,
    useList,
    useItem,
    useChildren,
    useCreate,
    useUpdate,
    useRemove,
    /** Loads a row into the cache before its page opens (e.g. on hover) */
    prefetch: (id: string, opts: { include?: readonly Inc[] } = {}, qc: QueryClient = appQueryClient) =>
      qc.prefetchQuery(itemQuery(id, includeKey(opts.include))),
    /** Refreshes one row (every cached copy), or everything of this table */
    invalidate: (id?: string, qc: QueryClient = appQueryClient) =>
      qc.invalidateQueries({ queryKey: id ? crudKeys.item(base, name, id) : crudKeys.all(base, name) }),
  }
}

/** Anything with a `useList` (a crudClient): what the relation pickers need */
export type ListSource<T extends { id: string }> = {
  name: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each table has its own filter type
  useList: (query?: any, opts?: { enabled?: boolean }) => ListResult<T>
}
