import { site } from '@backendformat/shared'
import { QueryClient } from '@tanstack/react-query'

/**
 * The ONE React cache of the site (TanStack Query): sign-in data (account page) and every table.
 * It lives only in this tab's memory: gone on reload, never shared with other users, and emptied
 * when the signed-in user changes (components/ClearCacheOnUserChange.tsx). Data counts as fresh for
 * site.cache.staleSeconds (5 minutes): pages opened again inside that time show it with NO request.
 * Your own changes update it at once (each change refreshes what it touched).
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: site.cache.staleSeconds * 1000,
      gcTime: 2 * site.cache.staleSeconds * 1000, // data no page uses is dropped from memory after this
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
