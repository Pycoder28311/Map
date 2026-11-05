import { QueryClient } from '@tanstack/react-query'

/**
 * The ONE React cache of the site (TanStack Query). It lives only in this tab's memory: gone on
 * reload, never shared with other users, and emptied when the signed-in user changes
 * (components/ClearCacheOnUserChange.tsx). Each query sets how long it counts as fresh (staleTime);
 * the default 0 means "show what we have, then refresh".
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 0,
      gcTime: 5 * 60 * 1000, // unused data is dropped from memory after 5 minutes
      retry: 1,
      refetchOnWindowFocus: true, // coming back to the tab refreshes stale data
    },
  },
})

/** Queries that hold nothing private and may survive a user change */
const PUBLIC_QUERIES = new Set(['public-config'])

/** Drops every cached answer that could belong to the previous user */
export const clearPrivateCache = () =>
  queryClient.removeQueries({ predicate: (q) => !PUBLIC_QUERIES.has(String(q.queryKey[0])) })
