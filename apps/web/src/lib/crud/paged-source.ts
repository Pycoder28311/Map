// usePagedSource(): any cursor-paginated endpoint as the same shape as useList, so <CrudList>,
// <CrudTable> and <LoadMore> work with endpoints outside the CRUD system too.
import { useInfiniteQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import type { ListResult, Page } from './client'

/**
 * @param key        what the data depends on, e.g. ['security-log', filter]. Stored under
 *                   ['crud', 'source', ...key], so it is private and dropped when the user changes
 * @param fetchPage  loads one page: `cursor` is null for the first one; return `nextCursor: null` at the end
 */
export function usePagedSource<T>(
  key: readonly unknown[],
  fetchPage: (cursor: string | null) => Promise<Page<T>>,
  opts: { enabled?: boolean; staleTime?: number } = {},
): ListResult<T> {
  const result = useInfiniteQuery({
    queryKey: ['crud', 'source', ...key],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    getNextPageParam: (last) => last.nextCursor,
    enabled: opts.enabled,
    staleTime: opts.staleTime,
  })
  const rows = useMemo(() => result.data?.pages.flatMap((p) => p.items) ?? [], [result.data])
  return { ...result, rows }
}
