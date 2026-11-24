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

/**
 * Drops every cached answer: any of them could belong to the previous user. (The public config
 * isn't a query: it comes with the page, lib/app-config.ts.)
 */
export const clearPrivateCache = () => queryClient.removeQueries()
