import type { AppType } from '@backendformat/api'
import { useQuery } from '@tanstack/react-query'
import { hc, parseResponse } from 'hono/client'

// Typed client for the Hono API: routes, inputs and JSON responses come from apps/api's AppType.
// e.g. await parseResponse(api.api.me.$get())  (parseResponse returns the body, throws on 4xx/5xx)
export const api = hc<AppType>(window.location.origin, {
  init: { credentials: 'include' },
})

/** Which sign-in options the server has switched on (email, Google, Turnstile) */
export const usePublicConfig = () =>
  useQuery({
    queryKey: ['public-config'],
    queryFn: () => parseResponse(api.api['public-config'].$get()),
    staleTime: 60_000,
  })

/**
 * The signed-in user as the API sees it, including `adminActive` (may use admin tools now) and
 * `passkeySession` (signed in with a passkey). Display only: the server checks every request again.
 */
export const useMe = (enabled = true) =>
  useQuery({
    queryKey: ['me'],
    queryFn: () => parseResponse(api.api.me.$get()),
    enabled,
  })
